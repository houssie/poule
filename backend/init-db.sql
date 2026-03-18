IF NOT EXISTS (SELECT name FROM sys.databases WHERE name = 'poulet_db')
BEGIN
    CREATE DATABASE poulet_db;
END
GO

USE poulet_db;
GO

-- ============================================================
-- DROP TABLES SI ELLES EXISTENT (pour forcer la recréation)
-- ============================================================
IF OBJECT_ID('transformation', 'U') IS NOT NULL DROP TABLE transformation;
IF OBJECT_ID('mortalite', 'U') IS NOT NULL DROP TABLE mortalite;
IF OBJECT_ID('lot', 'U') IS NOT NULL DROP TABLE lot;
IF OBJECT_ID('oeuf', 'U') IS NOT NULL DROP TABLE oeuf;
IF OBJECT_ID('config_poids', 'U') IS NOT NULL DROP TABLE config_poids;
IF OBJECT_ID('config_prix', 'U') IS NOT NULL DROP TABLE config_prix;
IF OBJECT_ID('race', 'U') IS NOT NULL DROP TABLE race;
GO

-- ============================================================
-- TABLE: race
-- ============================================================
CREATE TABLE race (
    id INT IDENTITY(1,1) PRIMARY KEY,
    nom NVARCHAR(50) NOT NULL UNIQUE,
    taux_perte_oeufs DECIMAL(5,2) DEFAULT 30,
    ratio_male_femelle DECIMAL(5,2) DEFAULT 50,
    capacite_ponte INT DEFAULT 250
);
GO

-- ============================================================
-- TABLE: config_poids
-- ============================================================
CREATE TABLE config_poids (
    id INT IDENTITY(1,1) PRIMARY KEY,
    race_id INT NOT NULL,
    semaine INT NOT NULL,
    poids_cumule DECIMAL(10,2) NOT NULL,
    variation DECIMAL(10,2) NULL,
    nourriture_jour DECIMAL(10,2) NOT NULL DEFAULT 0,
    FOREIGN KEY (race_id) REFERENCES race(id),
    UNIQUE(race_id, semaine)
);
GO

-- ============================================================
-- TABLE: config_prix
-- ============================================================
CREATE TABLE config_prix (
    id INT IDENTITY(1,1) PRIMARY KEY,
    race_id INT NOT NULL UNIQUE,
    prix_achat_tete DECIMAL(10,2) NOT NULL,
    prix_vente_gramme DECIMAL(10,2) NOT NULL,
    prix_nourriture_gramme DECIMAL(10,2) NOT NULL DEFAULT 0,
    prix_oeuf DECIMAL(10,2) NOT NULL DEFAULT 0,
    nb_jour_eclosion INT DEFAULT 30,
    FOREIGN KEY (race_id) REFERENCES race(id)
);
GO

-- ============================================================
-- TABLE: lot
-- ============================================================
CREATE TABLE lot (
    id INT IDENTITY(1,1) PRIMARY KEY,
    nom NVARCHAR(100) NOT NULL,
    date_entree DATE NOT NULL,
    nombre INT NOT NULL,
    race_id INT NOT NULL,
    age_entree_semaine INT NOT NULL DEFAULT 0,
    poids_initial DECIMAL(10,2) NOT NULL DEFAULT 0,
    source NVARCHAR(50) DEFAULT 'direct',
    sexe NVARCHAR(20) DEFAULT NULL,
    nombre_males INT DEFAULT 0,
    nombre_femelles INT DEFAULT 0,
    FOREIGN KEY (race_id) REFERENCES race(id)
);
GO

-- ============================================================
-- TABLE: oeuf
-- ============================================================
CREATE TABLE oeuf (
    id INT IDENTITY(1,1) PRIMARY KEY,
    date_reception DATE NOT NULL,
    race_id INT NOT NULL,
    nombre INT NOT NULL,
    FOREIGN KEY (race_id) REFERENCES race(id)
);
GO

-- ============================================================
-- TABLE: mortalite
-- ============================================================
CREATE TABLE mortalite (
    id INT IDENTITY(1,1) PRIMARY KEY,
    lot_id INT NOT NULL,
    date_mortalite DATE NOT NULL,
    nombre INT NOT NULL,
    taux_mort_male DECIMAL(5,2) DEFAULT 50,
    taux_mort_female DECIMAL(5,2) DEFAULT 50,
    FOREIGN KEY (lot_id) REFERENCES lot(id)
);
GO

-- ============================================================
-- TABLE: transformation
-- ============================================================
CREATE TABLE transformation (
    id INT IDENTITY(1,1) PRIMARY KEY,
    date_transformation DATE NOT NULL,
    race_id INT NOT NULL,
    oeufs_transformes INT NOT NULL,
    nouveaux_poussins INT NOT NULL,
    lot_id INT NULL,
    oeufs_pourris INT DEFAULT 0,
    FOREIGN KEY (race_id) REFERENCES race(id),
    FOREIGN KEY (lot_id) REFERENCES lot(id)
);
GO

-- ============================================================
-- DONNÉES INITIALES: race Borbonèze
-- ============================================================
DECLARE @borbo_id INT;
INSERT INTO race (nom, taux_perte_oeufs, ratio_male_femelle, capacite_ponte) 
VALUES ('Borbonèze', 0, 30, 250);
SET @borbo_id = @@IDENTITY;

-- ============================================================
-- DONNÉES INITIALES: config_poids
-- ============================================================
INSERT INTO config_poids (race_id, semaine, poids_cumule, variation, nourriture_jour) VALUES
(@borbo_id, 0,  50,  0, 0),
(@borbo_id, 1,  20,  75,   10.71),
(@borbo_id, 2,  25,  80,   11.43),
(@borbo_id, 3,  30,  100,  14.29),
(@borbo_id, 4,  40,  150,  21.43),
(@borbo_id, 5,  80,  170,  24.29),
(@borbo_id, 6,  85,  190,  27.14),
(@borbo_id, 7,  100, 200,  28.57),
(@borbo_id, 8,  100, 250,  35.71),
(@borbo_id, 9,  90,  270,  38.57),
(@borbo_id, 10, 140, 290,  41.43),
(@borbo_id, 11, 200, 300,  42.86),
(@borbo_id, 12, 220, 370,  52.86),
(@borbo_id, 13, 265, 390,  55.71),
(@borbo_id, 14, 285, 350,  50.00),
(@borbo_id, 15, 300, 300,  42.86),
(@borbo_id, 16, 350, 450,  64.29),
(@borbo_id, 17, 400, 500,  71.43),
(@borbo_id, 18, 420, 400,  57.14),
(@borbo_id, 19, 430, 500,  71.43),
(@borbo_id, 20, 500, 500,  71.43),
(@borbo_id, 21, 530, 650,  92.86),
(@borbo_id, 22, 600, 600,  85.71),
(@borbo_id, 23, 400, 750,  107.14),
(@borbo_id, 24, 100, 750,  107.14),
(@borbo_id, 25, 0,   600,  85.71);
GO

-- ============================================================
-- DONNÉES INITIALES: config_prix
-- ============================================================
DECLARE @borbo_prix INT = (SELECT id FROM race WHERE nom = 'Borbonèze');
INSERT INTO config_prix (race_id, prix_achat_tete, prix_vente_gramme, prix_nourriture_gramme, prix_oeuf, nb_jour_eclosion)
VALUES (@borbo_prix, 500, 15, 5, 500, 30);
GO

-- ============================================================
-- DONNÉES INITIALES: Lot 1 (500 poussins - 100% femelles)
-- ============================================================
DECLARE @borbo_lot INT = (SELECT id FROM race WHERE nom = 'Borbonèze');
INSERT INTO lot (nom, date_entree, nombre, race_id, age_entree_semaine, poids_initial, source, sexe, nombre_males, nombre_femelles)
VALUES ('Lot 1', '2026-01-01', 500, @borbo_lot, 0, 50.00, 'direct', NULL, 0, 500);
GO

-- ============================================================
-- DONNÉES INITIALES: oeufs
-- ============================================================
DECLARE @borbo_oeuf INT = (SELECT id FROM race WHERE nom = 'Borbonèze');
INSERT INTO oeuf (date_reception, race_id, nombre)
VALUES ('2026-02-02', @borbo_oeuf, 100);

INSERT INTO oeuf (date_reception, race_id, nombre)
VALUES ('2026-02-15', @borbo_oeuf, 150);
GO

-- ============================================================
-- DONNÉES INITIALES: mortalité Lot 1
-- ============================================================
DECLARE @lot1_id INT = (SELECT id FROM lot WHERE nom = 'Lot 1');
INSERT INTO mortalite (lot_id, date_mortalite, nombre, taux_mort_male, taux_mort_female)
VALUES (@lot1_id, '2026-02-01', 15, 40, 60);
GO

PRINT 'Base de données poulet_db initialisée avec succès !';
GO
