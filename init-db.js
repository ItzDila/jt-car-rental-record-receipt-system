const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const dbPath = path.join(__dirname, 'rentals.db');
const db = new sqlite3.Database(dbPath);

db.serialize(() => {
    db.run(`CREATE TABLE IF NOT EXISTS vehicles (
        id TEXT PRIMARY KEY,
        regNumber TEXT NOT NULL UNIQUE,
        make TEXT NOT NULL,
        model TEXT NOT NULL,
        year TEXT,
        color TEXT,
        fuelType TEXT DEFAULT 'Petrol',
        status TEXT DEFAULT 'available',
        notes TEXT,
        createdAt TEXT NOT NULL,
        updatedAt TEXT NOT NULL
    )`);

    db.run(`CREATE TABLE IF NOT EXISTS rentals (
        id TEXT PRIMARY KEY,
        rentalNumber TEXT,
        vehicleId TEXT,
        clientName TEXT NOT NULL,
        clientPhone TEXT NOT NULL,
        clientAddress TEXT NOT NULL,
        clientNIC TEXT NOT NULL,
        vehicle TEXT NOT NULL,
        rentalDate TEXT NOT NULL,
        rentalEndDate TEXT,
        days INTEGER,
        dayRate REAL NOT NULL,
        dayAmount REAL,
        depositPaid REAL DEFAULT 0,
        startMileage INTEGER NOT NULL,
        endMileage INTEGER,
        allocatedKm INTEGER,
        actualKm INTEGER,
        extraKm INTEGER,
        extraKmRate REAL NOT NULL,
        extraKmCharge REAL,
        otherAdditions TEXT DEFAULT '[]',
        otherDeductions TEXT DEFAULT '[]',
        additionsTotal REAL DEFAULT 0,
        deductionsTotal REAL DEFAULT 0,
        chargesTotal REAL,
        depositRemaining REAL,
        status TEXT DEFAULT 'active',
        createdAt TEXT NOT NULL,
        updatedAt TEXT NOT NULL,
        FOREIGN KEY (vehicleId) REFERENCES vehicles(id)
    )`, () => {
        console.log('✅ Database initialized with vehicles + rentals tables');
        db.close();
    });
});
