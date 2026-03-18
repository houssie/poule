const { getPool, sql } = require('./config/db');

async function migrateLots() {
    try {
        const pool = await getPool();

        // Trouver tous les lots femelles avec un lot mâles correspondant
        const lotsToMerge = await pool.request().query(`
            SELECT 
                lf.id as lot_femelle_id,
                lm.id as lot_male_id,
                t.id as transformation_id,
                lf.nombre as nb_females,
                lm.nombre as nb_males,
                lf.race_id,
                lf.date_entree,
                lf.poids_initial
            FROM lot lf
            INNER JOIN lot lm ON lf.race_id = lm.race_id 
                AND lf.date_entree = lm.date_entree
                AND lf.source = 'transformation'
                AND lm.source = 'transformation'
                AND lf.nombre_males = 0
                AND lm.nombre_femelles = 0
            INNER JOIN transformation t ON lf.id = t.lot_id
            WHERE lf.id < lm.id
        `);

        console.log(`\n📋 Trouvé ${lotsToMerge.recordset.length} transformation(s) à migrer...\n`);

        for (const merge of lotsToMerge.recordset) {
            const {
                lot_femelle_id,
                lot_male_id,
                transformation_id,
                nb_females,
                nb_males,
                race_id,
                date_entree,
                poids_initial
            } = merge;

            const total = nb_females + nb_males;

            // Mettre à jour le lot femelles pour en faire le lot unique
            await pool.request()
                .input('lotFemelleId', sql.Int, lot_femelle_id)
                .input('nomLot', sql.NVarChar, `Lot-Transfo-${new Date(date_entree).toISOString().split('T')[0]}`)
                .input('nombreMales', sql.Int, nb_males)
                .input('nombreFemelles', sql.Int, nb_females)
                .input('nombreTotal', sql.Int, total)
                .query(`
                    UPDATE lot
                    SET 
                        nom = @nomLot,
                        nombre = @nombreTotal,
                        nombre_males = @nombreMales,
                        nombre_femelles = @nombreFemelles,
                        sexe = NULL
                    WHERE id = @lotFemelleId
                `);

            // Déplacer les mortalités du lot mâles vers le lot femelles
            await pool.request()
                .input('lotMaleId', sql.Int, lot_male_id)
                .input('lotFemelleId2', sql.Int, lot_femelle_id)
                .query(`
                    UPDATE mortalite
                    SET lot_id = @lotFemelleId2
                    WHERE lot_id = @lotMaleId
                `);

            // Supprimer le lot mâles
            await pool.request()
                .input('lotMaleId2', sql.Int, lot_male_id)
                .query(`DELETE FROM lot WHERE id = @lotMaleId2`);

            console.log(`✅ Fusion: Lot #${lot_femelle_id} (♀${nb_females}) + Lot #${lot_male_id} (♂${nb_males}) = ${total} poussins`);
        }

        console.log('\n✨ Migration terminée avec succès!\n');
        process.exit(0);

    } catch (err) {
        console.error('❌ Erreur lors de la migration:', err.message);
        process.exit(1);
    }
}

migrateLots();
