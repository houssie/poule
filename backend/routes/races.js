const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../config/db');

// GET toutes les races
router.get('/', async (req, res) => {
    try {
        const pool = await getPool();
        const result = await pool.request().query('SELECT * FROM race ORDER BY nom');
        res.json(result.recordset);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// GET une race spécifique
router.get('/:id', async (req, res) => {
    try {
        const pool = await getPool();
        const result = await pool.request()
            .input('id', sql.Int, parseInt(req.params.id))
            .query(`SELECT * FROM race WHERE id = @id`);
        if (result.recordset.length === 0) {
            return res.status(404).json({ error: 'Race non trouvée' });
        }
        res.json(result.recordset[0]);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// POST nouvelle race
router.post('/', async (req, res) => {
    try {
        const { nom, taux_perte_oeufs, ratio_male_femelle, capacite_ponte } = req.body;
        if (!nom) {
            return res.status(400).json({ error: 'Nom de race requis' });
        }

        const pool = await getPool();
        const result = await pool.request()
            .input('nom', sql.NVarChar, nom)
            .input('taux_perte_oeufs', sql.Decimal(5, 2), taux_perte_oeufs ?? 30)
            .input('ratio_male_femelle', sql.Decimal(5, 2), ratio_male_femelle ?? 50)
            .input('capacite_ponte', sql.Int, capacite_ponte ?? 250)
            .query(`
                INSERT INTO race (nom, taux_perte_oeufs, ratio_male_femelle, capacite_ponte)
                VALUES (@nom, @taux_perte_oeufs, @ratio_male_femelle, @capacite_ponte);
                SELECT @@IDENTITY as id;
            `);
        
        res.status(201).json({
            id: result.recordset[0].id,
            nom,
            taux_perte_oeufs: taux_perte_oeufs != null ? parseFloat(taux_perte_oeufs) : 30,
            ratio_male_femelle: ratio_male_femelle != null ? parseFloat(ratio_male_femelle) : 50,
            capacite_ponte: capacite_ponte != null ? parseInt(capacite_ponte) : 250
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// PUT mettre à jour une race
router.put('/:id', async (req, res) => {
    try {
        const { nom, taux_perte_oeufs, ratio_male_femelle, capacite_ponte } = req.body;
        const pool = await getPool();

        // Construire la requête dynamiquement
        let updateFields = [];
        const request = pool.request().input('id', sql.Int, parseInt(req.params.id));
        
        if (nom !== undefined) {
            updateFields.push(`nom = @nom`);
            request.input('nom', sql.NVarChar, nom);
        }
        if (taux_perte_oeufs !== undefined) {
            updateFields.push(`taux_perte_oeufs = @taux_perte_oeufs`);
            request.input('taux_perte_oeufs', sql.Decimal(5, 2), taux_perte_oeufs != null ? parseFloat(taux_perte_oeufs) : 30);
        }
        if (ratio_male_femelle !== undefined) {
            updateFields.push(`ratio_male_femelle = @ratio_male_femelle`);
            request.input('ratio_male_femelle', sql.Decimal(5, 2), ratio_male_femelle != null ? parseFloat(ratio_male_femelle) : 50);
        }
        if (capacite_ponte !== undefined) {
            updateFields.push(`capacite_ponte = @capacite_ponte`);
            request.input('capacite_ponte', sql.Int, parseInt(capacite_ponte));
        }
        
        if (updateFields.length === 0) {
            return res.status(400).json({ error: 'Aucun champ à mettre à jour' });
        }
        
        const updateQuery = `UPDATE race SET ${updateFields.join(', ')} WHERE id = @id; SELECT * FROM race WHERE id = @id`;
        const result = await request.query(updateQuery);

        // result.recordset = dernier recordset (le SELECT)
        const updatedRace = result.recordset && result.recordset.length > 0 ? result.recordset[0] : null;

        if (!updatedRace) {
            return res.status(404).json({ error: 'Race non trouvée' });
        }

        // Recalculer les lots de transformation si taux_perte_oeufs ou ratio_male_femelle ont changé
        if (taux_perte_oeufs !== undefined || ratio_male_femelle !== undefined) {
            const newTauxPerte = parseFloat(updatedRace.taux_perte_oeufs) / 100;
            const newRatioMale = parseFloat(updatedRace.ratio_male_femelle) / 100;

            // Récupérer toutes les transformations de cette race
            const transResult = await pool.request()
                .input('raceIdTrans', sql.Int, parseInt(req.params.id))
                .query(`
                    SELECT t.id as trans_id, t.oeufs_transformes, t.lot_id,
                           l.id as lot_femelle_id, l.date_entree
                    FROM transformation t
                    JOIN lot l ON t.lot_id = l.id
                    WHERE t.race_id = @raceIdTrans AND l.source = 'transformation'
                `);

            for (const trans of transResult.recordset) {
                const totalOeufs = trans.oeufs_transformes;
                const oeufsViables = Math.floor(totalOeufs * (1 - newTauxPerte));
                const oeufsPourtis = totalOeufs - oeufsViables;
                const malesCount = Math.floor(oeufsViables * newRatioMale);
                const femellesCount = oeufsViables - malesCount;

                // Mettre à jour la transformation
                await pool.request()
                    .input('transId', sql.Int, trans.trans_id)
                    .input('nouveauxPoussins', sql.Int, oeufsViables)
                    .input('oeufsPourtis', sql.Int, oeufsPourtis)
                    .query(`
                        UPDATE transformation
                        SET nouveaux_poussins = @nouveauxPoussins, oeufs_pourris = @oeufsPourtis
                        WHERE id = @transId
                    `);

                // Mettre à jour le lot unique avec mâles + femelles
                await pool.request()
                    .input('lotId', sql.Int, trans.lot_femelle_id)
                    .input('nombreTotal', sql.Int, oeufsViables)
                    .input('nombreMales', sql.Int, malesCount)
                    .input('nombreFemelles', sql.Int, femellesCount)
                    .query(`
                        UPDATE lot
                        SET nombre = @nombreTotal, nombre_males = @nombreMales, nombre_femelles = @nombreFemelles
                        WHERE id = @lotId
                    `);
            }
        }

        res.json(updatedRace);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// DELETE une race
router.delete('/:id', async (req, res) => {
    try {
        const pool = await getPool();
        
        // Vérifier qu'il y a d'autres races
        const countResult = await pool.request()
            .query(`SELECT COUNT(*) as count FROM race`);
        
        if (countResult.recordset[0].count <= 1) {
            return res.status(400).json({ error: 'Impossible de supprimer la dernière race' });
        }
        
        // Vérifier s'il y a des lots pour cette race
        const lotsResult = await pool.request()
            .input('race_id', sql.Int, parseInt(req.params.id))
            .query(`SELECT COUNT(*) as count FROM lot WHERE race_id = @race_id`);
        
        if (lotsResult.recordset[0].count > 0) {
            return res.status(400).json({ error: 'Impossible de supprimer : cette race a des lots associés' });
        }
        
        await pool.request()
            .input('id', sql.Int, parseInt(req.params.id))
            .query(`DELETE FROM race WHERE id = @id`);
        
        res.json({ message: 'Race supprimée avec succès' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;
