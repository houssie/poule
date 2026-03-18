-- ============================================================
-- MIGRATION: Fusionner les lots mâles/femelles séparés en un seul lot
-- ============================================================

USE poulet_db;
GO

-- Identifier et fusionner les transformations avec 2 lots séparés
DECLARE @cursor CURSOR;
DECLARE @lot_femelle_id INT;
DECLARE @lot_male_id INT;
DECLARE @lot_femelle_nom NVARCHAR(100);
DECLARE @transformation_id INT;
DECLARE @nb_females INT;
DECLARE @nb_males INT;
DECLARE @nb_total INT;
DECLARE @date_entree DATE;

SET @cursor = CURSOR FOR
    SELECT 
        lf.id as lot_femelle_id,
        lm.id as lot_male_id,
        t.id as transformation_id,
        lf.nombre as nb_females,
        lm.nombre as nb_males,
        lf.nombre + lm.nombre as nb_total,
        lf.date_entree
    FROM lot lf
    JOIN lot lm ON lf.race_id = lm.race_id 
        AND lf.date_entree = lm.date_entree
        AND lf.source = 'transformation'
        AND lm.source = 'transformation'
        AND lf.nombre_females > 0 
        AND lf.nombre_males = 0
        AND lm.nombre_males > 0 
        AND lm.nombre_females = 0
    JOIN transformation t ON lf.id = t.lot_id;

OPEN @cursor;

FETCH NEXT FROM @cursor 
INTO @lot_femelle_id, @lot_male_id, @transformation_id, @nb_females, @nb_males, @nb_total, @date_entree;

WHILE @@FETCH_STATUS = 0
BEGIN
    BEGIN TRY
        -- Mettre à jour le lot femelles pour en faire le lot unique
        UPDATE lot
        SET 
            nom = 'Lot-Transfo-' + CONVERT(VARCHAR(10), @date_entree, 23),
            nombre = @nb_total,
            nombre_males = @nb_males,
            nombre_femelles = @nb_females,
            sexe = NULL
        WHERE id = @lot_femelle_id;

        -- Déplacer les mortalités du lot mâles vers le lot femelles
        UPDATE mortalite
        SET lot_id = @lot_femelle_id
        WHERE lot_id = @lot_male_id;

        -- Supprimer le lot mâles
        DELETE FROM lot WHERE id = @lot_male_id;

        PRINT 'Fusion: Lot #' + CAST(@lot_femelle_id AS VARCHAR) + ' + Lot #' + CAST(@lot_male_id AS VARCHAR) + ' = ' + CAST(@nb_total AS VARCHAR) + ' poussins';

    END TRY
    BEGIN CATCH
        PRINT 'ERREUR lors de la fusion des lots #' + CAST(@lot_femelle_id AS VARCHAR) + ' et #' + CAST(@lot_male_id AS VARCHAR);
        PRINT ERROR_MESSAGE();
    END CATCH

    FETCH NEXT FROM @cursor 
    INTO @lot_femelle_id, @lot_male_id, @transformation_id, @nb_females, @nb_males, @nb_total, @date_entree;
END;

CLOSE @cursor;
DEALLOCATE @cursor;

PRINT '✅ Migration des lots terminée !';
GO
