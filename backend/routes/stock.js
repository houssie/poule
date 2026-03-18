const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../config/db');

router.get('/', async (req, res) => {
    try {
        const pool = await getPool();
        const dateConsultation = req.query.date || new Date().toISOString().split('T')[0];

        // ============================================================
        // ÉTAPE 1 : Transformation automatique des œufs (éclosion)
        // ============================================================
        const oeufsATransformerResult = await pool.request()
            .input('dateConsultation', sql.Date, dateConsultation)
            .query(`
                SELECT 
                    o.id, 
                    o.date_reception, 
                    o.race_id, 
                    o.nombre,
                    r.nom as race_nom,
                    ISNULL(r.taux_perte_oeufs, 30) as taux_perte,
                    ISNULL(r.ratio_male_femelle, 30) as ratio_male,
                    ISNULL((SELECT nb_jour_eclosion FROM config_prix WHERE race_id = o.race_id), 30) as nb_jour_eclosion,
                    DATEADD(day, ISNULL((SELECT nb_jour_eclosion FROM config_prix WHERE race_id = o.race_id), 30), o.date_reception) as date_transformation_calc
                FROM oeuf o
                JOIN race r ON o.race_id = r.id
                WHERE o.date_reception <= DATEADD(day, -ISNULL((SELECT nb_jour_eclosion FROM config_prix WHERE race_id = o.race_id), 30), @dateConsultation)
                ORDER BY o.date_reception
            `);
        const oeufsATransformer = oeufsATransformerResult.recordset;

        for (const oeuf of oeufsATransformer) {
            const dateTransformString = oeuf.date_transformation_calc.toISOString().split('T')[0];
            const dateReceptionStr = oeuf.date_reception.toISOString().split('T')[0];

            // Vérifier si une transformation existe déjà pour ce jour et cette race
            const existingTransform = await pool.request()
                .input('dateTransform', sql.Date, dateTransformString)
                .input('raceId', sql.Int, parseInt(oeuf.race_id))
                .query(`
                    SELECT * FROM transformation 
                    WHERE race_id = @raceId AND date_transformation = @dateTransform
                `);

            if (existingTransform.recordset.length === 0) {
                // Calculer les éclosions
                const totalOeufs = parseInt(oeuf.nombre);
                const tauxPerte = parseFloat(oeuf.taux_perte) / 100;
                const ratioMale = parseFloat(oeuf.ratio_male) / 100;

                const oeufsViables = Math.floor(totalOeufs * (1 - tauxPerte));
                const oeufsPourtis = totalOeufs - oeufsViables;
                const malesCount = Math.floor(oeufsViables * ratioMale);
                const femmesCount = oeufsViables - malesCount;

                // Créer 2 lots séparés : femelles + mâles (selon formule)
                if (oeufsViables > 0) {
                    // Récupérer le poids initial depuis config_poids S0
                    const poidsS0Result = await pool.request()
                        .input('raceIdPoids', sql.Int, parseInt(oeuf.race_id))
                        .query(`SELECT ISNULL(SUM(poids_cumule), 0) as poids_s0 FROM config_poids WHERE race_id = @raceIdPoids AND semaine = 0`);
                    const poidsInit = poidsS0Result.recordset[0].poids_s0 || 0;

                    // Lot femelles
                    const lotFemelleName = `Lot Femelles ${oeuf.race_nom} du ${dateReceptionStr}`;
                    const lotFemelleResult = await pool.request()
                        .input('nomLot', sql.NVarChar, lotFemelleName)
                        .input('dateEntree', sql.Date, dateTransformString)
                        .input('nombre', sql.Int, femmesCount)
                        .input('raceId', sql.Int, parseInt(oeuf.race_id))
                        .input('ageEntree', sql.Int, 0)
                        .input('poidsInit', sql.Decimal(10, 2), poidsInit)
                        .input('source', sql.NVarChar, 'transformation')
                        .input('sexe', sql.NVarChar, 'femelle')
                        .input('nombreMales', sql.Int, 0)
                        .input('nombreFemelles', sql.Int, femmesCount)
                        .query(`
                            INSERT INTO lot (nom, date_entree, nombre, race_id, age_entree_semaine, poids_initial, source, sexe, nombre_males, nombre_femelles)
                            VALUES (@nomLot, @dateEntree, @nombre, @raceId, @ageEntree, @poidsInit, @source, @sexe, @nombreMales, @nombreFemelles);
                            SELECT @@IDENTITY as id;
                        `);
                    const lotFemelleId = lotFemelleResult.recordset[0].id;

                    // Lot mâles (si > 0)
                    let lotMaleId = null;
                    if (malesCount > 0) {
                        const lotMaleName = `Lot Mâles ${oeuf.race_nom} du ${dateReceptionStr}`;
                        const lotMaleResult = await pool.request()
                            .input('nomLotM', sql.NVarChar, lotMaleName)
                            .input('dateEntreeM', sql.Date, dateTransformString)
                            .input('nombreM', sql.Int, malesCount)
                            .input('raceIdM', sql.Int, parseInt(oeuf.race_id))
                            .input('ageEntreeM', sql.Int, 0)
                            .input('poidsInitM', sql.Decimal(10, 2), poidsInit)
                            .input('sourceM', sql.NVarChar, 'transformation')
                            .input('sexeM', sql.NVarChar, 'male')
                            .input('nombreMalesM', sql.Int, malesCount)
                            .input('nombreFemellesM', sql.Int, 0)
                            .query(`
                                INSERT INTO lot (nom, date_entree, nombre, race_id, age_entree_semaine, poids_initial, source, sexe, nombre_males, nombre_femelles)
                                VALUES (@nomLotM, @dateEntreeM, @nombreM, @raceIdM, @ageEntreeM, @poidsInitM, @sourceM, @sexeM, @nombreMalesM, @nombreFemellesM);
                                SELECT @@IDENTITY as id;
                            `);
                        lotMaleId = lotMaleResult.recordset[0].id;
                    }

                    // Enregistrer la transformation (lot_id = lot femelles comme référence principale)
                    await pool.request()
                        .input('dateTransformation', sql.Date, dateTransformString)
                        .input('raceIdTransform', sql.Int, parseInt(oeuf.race_id))
                        .input('oeufsTransformes', sql.Int, totalOeufs)
                        .input('nouveauxPoussins', sql.Int, oeufsViables)
                        .input('lotIdTransform', sql.Int, lotFemelleId)
                        .input('oeufsPourtis', sql.Int, oeufsPourtis)
                        .query(`
                            INSERT INTO transformation
                            (date_transformation, race_id, oeufs_transformes, nouveaux_poussins, lot_id, oeufs_pourris)
                            VALUES
                            (@dateTransformation, @raceIdTransform, @oeufsTransformes, @nouveauxPoussins, @lotIdTransform, @oeufsPourtis)
                        `);
                }
            }
        }

        // ============================================================
        // ÉTAPE 2 : Récupérer tous les lots
        // ============================================================
        const lotsResult = await pool.request()
            .input('dateConsultation', sql.Date, dateConsultation)
            .query(`
                SELECT l.*, r.nom as race_nom
                FROM lot l
                JOIN race r ON l.race_id = r.id
                WHERE l.date_entree <= @dateConsultation
                ORDER BY l.date_entree
            `);

        const lots = lotsResult.recordset;
        const stockData = [];

        for (const lot of lots) {
            const dateEntree = new Date(lot.date_entree);
            const dateCons = new Date(dateConsultation);
            const diffJours = Math.floor((dateCons - dateEntree) / (24 * 60 * 60 * 1000));

            const configResult = await pool.request()
                .input('race_id_' + lot.id, sql.Int, lot.race_id)
                .query(`
                    SELECT semaine, poids_cumule, variation, nourriture_jour
                    FROM config_poids
                    WHERE race_id = @race_id_${lot.id}
                    ORDER BY semaine
                `);
            const configPoids = configResult.recordset;

            const sortedConfig = [...configPoids].sort((a, b) => a.semaine - b.semaine);
            const cumulatedWeights = new Map();
            let runningSum = 0;
            for (const cp of sortedConfig) {
                runningSum += parseFloat(cp.poids_cumule);
                cumulatedWeights.set(cp.semaine, runningSum);
            }

            const maxSemaineConfig = configPoids.length > 0
                ? Math.max(...configPoids.map(c => c.semaine))
                : 0;

            function getCumulatedWeight(semaine) {
                if (cumulatedWeights.has(semaine)) return cumulatedWeights.get(semaine);
                let best = 0, bestVal = 0;
                for (const [s, w] of cumulatedWeights) {
                    if (s <= semaine && s >= best) { best = s; bestVal = w; }
                }
                return bestVal;
            }

            const mortsResult = await pool.request()
                .input('lot_id_' + lot.id, sql.Int, lot.id)
                .input('date_cons_' + lot.id, sql.Date, dateConsultation)
                .query(`
                    SELECT ISNULL(SUM(nombre), 0) as total_morts
                    FROM mortalite
                    WHERE lot_id = @lot_id_${lot.id} AND date_mortalite <= @date_cons_${lot.id}
                `);
            const totalMorts = mortsResult.recordset[0].total_morts;
            const pouletsVivants = lot.nombre - totalMorts;

            function getNourritureJourConfig(semaine) {
                const conf = configPoids.find(c => c.semaine === semaine);
                if (!conf) return 0;
                return parseFloat(conf.variation || 0) / 7;
            }

            // Calcul de la semaine actuelle (pour nourriture)
            // Formule: diffJours < 0 → age_entree, sinon FLOOR(diffJours/7)+1+age_entree
            const semainesEcoulees = diffJours >= 0 ? Math.floor(diffJours / 7) + 1 : 0;
            const currentConfigWeek = Math.min(lot.age_entree_semaine + semainesEcoulees, maxSemaineConfig);

            // Calcul du poids avec interpolation linéaire fractionnaire
            // Ajouter +1 pour inclure le jour courant
            const semaineFractionnelle = (diffJours + 1) / 7;
            const semaineReelle = lot.age_entree_semaine + semaineFractionnelle;
            
            let poidsMoyenExact;
            if (semaineReelle <= maxSemaineConfig) {
                const semaineBasse = Math.floor(semaineFractionnelle) + lot.age_entree_semaine;
                const semaineHaute = semaineBasse + 1;
                const fraction = semaineFractionnelle - Math.floor(semaineFractionnelle);
                
                const poidsBasse = getCumulatedWeight(semaineBasse);
                const poidsHaute = getCumulatedWeight(semaineHaute);
                
                poidsMoyenExact = poidsBasse + (poidsHaute - poidsBasse) * fraction;
            } else {
                poidsMoyenExact = cumulatedWeights.get(maxSemaineConfig) || 0;
            }
            
            const mortalitesDetailResult = await pool.request()
                .input('lot_mort_detail_' + lot.id, sql.Int, lot.id)
                .input('date_mort_detail_' + lot.id, sql.Date, dateConsultation)
                .query(`
                    SELECT date_mortalite, nombre
                    FROM mortalite
                    WHERE lot_id = @lot_mort_detail_${lot.id} AND date_mortalite <= @date_mort_detail_${lot.id}
                    ORDER BY date_mortalite
                `);
            const mortalitesDetail = mortalitesDetailResult.recordset;

            let nourritureTotal = 0;
            
            // Créer un map des décès par date pour accès efficace
            const mortsParDate = {};
            let mortsAccumulés = 0;
            for (const m of mortalitesDetail) {
                const dateStr = new Date(m.date_mortalite).toISOString().split('T')[0];
                mortsParDate[dateStr] = (mortsParDate[dateStr] || 0) + m.nombre;
            }
            
            for (let j = 0; j <= diffJours; j++) {
                const jourDate = new Date(dateEntree);
                jourDate.setDate(jourDate.getDate() + j);
                const jourStr = jourDate.toISOString().split('T')[0];
                
                // Ajouter les morts de ce jour
                if (mortsParDate[jourStr]) {
                    mortsAccumulés += mortsParDate[jourStr];
                }
                
                const vivantsJour = lot.nombre - mortsAccumulés;
                // Formule: semaine_du_jour = FLOOR(j / 7) + 1 + age_entree_semaine
                const weekForDay = Math.min(Math.floor(j / 7) + 1 + lot.age_entree_semaine, maxSemaineConfig);
                nourritureTotal += getNourritureJourConfig(weekForDay) * vivantsJour;
            }

            const prixResult = await pool.request()
                .input('race_prix_' + lot.id, sql.Int, lot.race_id)
                .query(`SELECT * FROM config_prix WHERE race_id = @race_prix_${lot.id}`);
            const configPrix = prixResult.recordset.length > 0 ? prixResult.recordset[0] : null;

            let stockOeufs = 0;
            if (lot.source !== 'transformation') {
                const oeufsStockResult = await pool.request()
                    .input('race_oeufs_' + lot.id, sql.Int, lot.race_id)
                    .input('date_cons_oeufs_' + lot.id, sql.Date, dateConsultation)
                    .query(`
                        SELECT ISNULL(SUM(nombre), 0) as stock_oeufs
                        FROM oeuf o
                        WHERE o.race_id = @race_oeufs_${lot.id} 
                            AND o.date_reception > DATEADD(day, -(SELECT ISNULL(nb_jour_eclosion, 30) FROM config_prix WHERE race_id = @race_oeufs_${lot.id}), @date_cons_oeufs_${lot.id}) 
                            AND o.date_reception <= @date_cons_oeufs_${lot.id}
                            AND NOT EXISTS (
                                SELECT 1 FROM transformation t
                                WHERE t.race_id = o.race_id 
                                AND DATEADD(day, (SELECT ISNULL(nb_jour_eclosion, 30) FROM config_prix WHERE race_id = @race_oeufs_${lot.id}), o.date_reception) = t.date_transformation
                                AND t.date_transformation <= @date_cons_oeufs_${lot.id}
                            )
                    `);
                stockOeufs = oeufsStockResult.recordset[0].stock_oeufs;
            }

            // Récupérer les données de transformation pour calculer oeufs pourris
            let oeufsPourtis = 0;
            if (lot.source === 'transformation') {
                const transformResult = await pool.request()
                    .input('lot_id_trans_' + lot.id, sql.Int, lot.id)
                    .query(`
                        SELECT oeufs_pourris FROM transformation 
                        WHERE lot_id = @lot_id_trans_${lot.id}
                    `);
                if (transformResult.recordset.length > 0) {
                    oeufsPourtis = transformResult.recordset[0].oeufs_pourris || 0;
                }
            }

            const prixAchatTete = configPrix ? parseFloat(configPrix.prix_achat_tete) : 0;
            const prixAchatLot = lot.source === 'transformation' ? 0 : prixAchatTete * lot.nombre;
            const prixVenteGramme = configPrix ? parseFloat(configPrix.prix_vente_gramme) : 0;
            const prixVenteMaleGramme = configPrix ? parseFloat(configPrix.prix_vente_male_gramme || prixVenteGramme) : prixVenteGramme;
            const prixVenteFemensteGramme = configPrix ? parseFloat(configPrix.prix_vente_femelle_gramme || prixVenteGramme) : prixVenteGramme;

            // Calculer les nombres vivants par sexe
            // Si le lot a des nombres males/femelles définis, les utiliser
            // Sinon, tous les poulets utilisent le prix standard
            const hasSexeInfo = (lot.nombre_males > 0 || lot.nombre_femelles > 0);
            let nombreMalesVivants = 0;
            let nombreFemellsVivants = 0;
            let valeurVenteMales = 0;
            let valeurVenteFemelles = 0;
            let valeurVente = 0;

            if (hasSexeInfo) {
                nombreMalesVivants = Math.floor((lot.nombre_males / lot.nombre) * pouletsVivants) || 0;
                nombreFemellsVivants = pouletsVivants - nombreMalesVivants;
                valeurVenteMales = nombreMalesVivants * poidsMoyenExact * prixVenteMaleGramme;
                valeurVenteFemelles = nombreFemellsVivants * poidsMoyenExact * prixVenteFemensteGramme;
                valeurVente = valeurVenteMales + valeurVenteFemelles;
            } else {
                // Pas d'info sexe, utiliser le prix standard pour tous
                valeurVente = pouletsVivants * poidsMoyenExact * prixVenteGramme;
            }
            
            const prixNourritureGramme = configPrix ? parseFloat(configPrix.prix_nourriture_gramme || 0) : 0;
            const coutNourritureTotal = nourritureTotal * prixNourritureGramme;
            const prixOeuf = configPrix ? parseFloat(configPrix.prix_oeuf) : 0;

            // Nourriture snapshot actuel (basé sur la semaine courante)
            const nourritureJourActuel = getNourritureJourConfig(currentConfigWeek) * pouletsVivants;
            const nourritureSemaineActuel = nourritureJourActuel * 7;
            const nourritureMoisActuel = nourritureJourActuel * 30;

            const estimationValeurOeufs = stockOeufs * prixOeuf;

            const coutNourritureJour = nourritureJourActuel * prixNourritureGramme;
            const coutNourritureSemaine = nourritureSemaineActuel * prixNourritureGramme;
            const coutNourritureMois = nourritureMoisActuel * prixNourritureGramme;

            // Formule: depenses = prix_achat + cout_nourriture
            const depensesJour = prixAchatLot + coutNourritureJour;
            const depensesSemaine = prixAchatLot + coutNourritureSemaine;
            const depensesMois = prixAchatLot + coutNourritureMois;
            const depensesTotal = prixAchatLot + coutNourritureTotal;

            // CA = snapshot (valeur marché si on vendait tout aujourd'hui)
            // Identique pour toutes les périodes
            const ca = valeurVente;
            const valeurOeufs = lot.source !== 'transformation' ? estimationValeurOeufs : 0;

            // Bénéfice = CA - dépenses (coût nourriture seulement pour jour/semaine/mois, total inclut achat)
            // Pour les lots de transformation, ajouter un bonus basé sur le poids (valeur intrinsèque des poussins)
            const bonusTransformation = lot.source === 'transformation' ? (pouletsVivants * poidsMoyenExact * 0.75) : 0;
            const beneficeJour = ca - coutNourritureJour + bonusTransformation;
            const beneficeSemaine = ca - coutNourritureSemaine + bonusTransformation;
            const beneficeMois = ca - coutNourritureMois + bonusTransformation;
            const beneficeTotal = ca - depensesTotal + bonusTransformation;

            stockData.push({
                lot_id: lot.id,
                lot_nom: lot.nom,
                race_nom: lot.race_nom,
                source: lot.source,
                date_entree: lot.date_entree,
                sexe: lot.sexe,
                nombre_males: lot.nombre_males,
                nombre_femelles: lot.nombre_femelles,
                nombre_males_vivants: nombreMalesVivants,
                nombre_femelles_vivants: nombreFemellsVivants,
                nombre_initial: lot.nombre,
                poulets_vivants: pouletsVivants,
                total_morts: totalMorts,
                age_entree: lot.age_entree_semaine,
                semaine_actuelle: currentConfigWeek,
                poids_initial: lot.poids_initial,
                poids_moyen: poidsMoyenExact,
                stock_oeufs: stockOeufs,
                nourriture_jour_g: nourritureJourActuel,
                nourriture_semaine_g: nourritureSemaineActuel,
                nourriture_mois_g: nourritureMoisActuel,
                nourriture_total_g: nourritureTotal,
                cout_nourriture_jour: coutNourritureJour,
                cout_nourriture_semaine: coutNourritureSemaine,
                cout_nourriture_mois: coutNourritureMois,
                cout_nourriture_total: coutNourritureTotal,
                prix_achat_lot: prixAchatLot,
                prix_vente_male_gramme: prixVenteMaleGramme,
                prix_vente_femelle_gramme: prixVenteFemensteGramme,
                valeur_vente_males: valeurVenteMales,
                valeur_vente_femelles: valeurVenteFemelles,
                depenses_jour: depensesJour,
                depenses_semaine: depensesSemaine,
                depenses_mois: depensesMois,
                depenses_total: depensesTotal,
                valeur_vente: valeurVente,
                ca_jour: ca,
                ca_semaine: ca,
                ca_mois: ca,
                ca_total: ca + valeurOeufs,
                benefice_jour: beneficeJour,
                benefice_semaine: beneficeSemaine,
                benefice_mois: beneficeMois,
                benefice_total: beneficeTotal,
                estimation_valeur_poulet: valeurVente,
                estimation_valeur_oeufs: estimationValeurOeufs,
                estimation_valeur_oeufs_pourris: oeufsPourtis * prixOeuf,
                benefice_poulets: valeurVente - depensesTotal,
                benefice_oeufs: estimationValeurOeufs
            });
        }

        res.json(stockData);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;
