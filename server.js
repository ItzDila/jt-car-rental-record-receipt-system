const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const cors = require('cors');
const bodyParser = require('body-parser');
const { v4: uuidv4 } = require('uuid');
const path = require('path');
const PDFDocument = require('pdfkit');
const fs = require('fs');
const XLSX = require('xlsx');
const os = require('os');

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors({ origin: '*' }));
app.use(bodyParser.json());
app.use(express.static('public'));

const dbPath = path.join(__dirname, 'rentals.db');
const db = new sqlite3.Database(dbPath);

const getLanIp = () => {
    const interfaces = os.networkInterfaces();
    for (const name of Object.keys(interfaces)) {
        for (const net of interfaces[name] || []) {
            if (net.family === 'IPv4' && !net.internal) return net.address;
        }
    }
    return '127.0.0.1';
};

// ── DB SETUP ─────────────────────────────────────────────────────────────────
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
    )`);

    // Migration: add missing columns to existing rentals table
    const migrCols = [
        `ALTER TABLE rentals ADD COLUMN rentalNumber TEXT`,
        `ALTER TABLE rentals ADD COLUMN vehicleId TEXT`,
        `ALTER TABLE rentals ADD COLUMN otherAdditions TEXT DEFAULT '[]'`,
        `ALTER TABLE rentals ADD COLUMN otherDeductions TEXT DEFAULT '[]'`,
        `ALTER TABLE rentals ADD COLUMN additionsTotal REAL DEFAULT 0`,
        `ALTER TABLE rentals ADD COLUMN deductionsTotal REAL DEFAULT 0`,
        `ALTER TABLE rentals ADD COLUMN chargesTotal REAL DEFAULT 0`,
    ];
    migrCols.forEach(sql => db.run(sql, () => {}));
});

// ── HELPERS ───────────────────────────────────────────────────────────────────
const calcDays = (s, e) => {
    const start = new Date(s);
    const end = new Date(e);
    const ms = end - start;
    if (isNaN(start.getTime()) || isNaN(end.getTime()) || !Number.isFinite(ms)) return 1;
    return Math.max(1, Math.ceil(ms / (1000 * 60 * 60 * 24)));
};

const toNum = (v, d = 0) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : d;
};

const toInt = (v, d = 0) => {
    const n = parseInt(v, 10);
    return Number.isFinite(n) ? n : d;
};

const calcRental = (d) => {
    const days = calcDays(d.rentalDate, d.rentalEndDate);
    const dayAmt = days * parseFloat(d.dayRate || 0);
    const allocKm = days * 100;
    const actKm = parseInt(d.endMileage || 0) - parseInt(d.startMileage || 0);
    const exKm = Math.max(0, actKm - allocKm);
    const exCharge = exKm * parseFloat(d.extraKmRate || 0);
    const deposit = parseFloat(d.depositPaid || 0);
    const parseArr = (v) => Array.isArray(v) ? v : (() => { try { return JSON.parse(v || '[]'); } catch (e) { return []; } })();
    const addArr = parseArr(d.otherAdditions);
    const dedArr = parseArr(d.otherDeductions);
    const addTotal = addArr.reduce((s, c) => s + (parseFloat(c.amount) || 0), 0);
    const dedTotal = dedArr.reduce((s, c) => s + (parseFloat(c.amount) || 0), 0);
    const chargesTotal = dayAmt + exCharge + addTotal;
    const total = chargesTotal - dedTotal;
    const depRem = deposit - total;
    return {
        days,
        dayAmount: +dayAmt.toFixed(2),
        allocatedKm: allocKm,
        actualKm: actKm,
        extraKm: exKm,
        extraKmCharge: +exCharge.toFixed(2),
        additionsTotal: +addTotal.toFixed(2),
        deductionsTotal: +dedTotal.toFixed(2),
        chargesTotal: +chargesTotal.toFixed(2),
        depositRemaining: +depRem.toFixed(2)
    };
};

const genRentalNumber = () => {
    const now = new Date();
    const y = now.getFullYear().toString().slice(-2);
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    const r = Math.floor(1000 + Math.random() * 9000);
    return `RNT-${y}${m}${d}-${r}`;
};

const money = (v) => `Rs. ${Number(v || 0).toFixed(2)}`;
const fmtDate = (v) => { const d = new Date(v); return isNaN(d.getTime()) ? '-' : d.toLocaleDateString('en-GB'); };
const parseArr = (v) => { try { return JSON.parse(v || '[]'); } catch (e) { return []; } };

// ── VEHICLES API ──────────────────────────────────────────────────────────────
app.get('/api/vehicles', (req, res) => {
    db.all('SELECT * FROM vehicles ORDER BY make, model', (err, rows) => res.json(rows || []));
});

app.post('/api/vehicles', (req, res) => {
    const id = uuidv4();
    const now = new Date().toISOString();
    const b = req.body;
    db.run(
        `INSERT INTO vehicles (id, regNumber, make, model, year, color, fuelType, status, notes, createdAt, updatedAt)
         VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
        [id, b.regNumber, b.make, b.model, b.year || '', b.color || '', b.fuelType || 'Petrol',
         b.status || 'available', b.notes || '', now, now],
        function (err) {
            if (err) return res.status(400).json({ error: err.message });
            db.get('SELECT * FROM vehicles WHERE id=?', [id], (e, row) => res.json(row));
        }
    );
});

app.put('/api/vehicles/:id', (req, res) => {
    const now = new Date().toISOString();
    const b = req.body;
    db.run(
        `UPDATE vehicles SET regNumber=?, make=?, model=?, year=?, color=?, fuelType=?, status=?, notes=?, updatedAt=? WHERE id=?`,
        [b.regNumber, b.make, b.model, b.year || '', b.color || '', b.fuelType || 'Petrol',
         b.status || 'available', b.notes || '', now, req.params.id],
        function (err) {
            if (err) return res.status(400).json({ error: err.message });
            db.get('SELECT * FROM vehicles WHERE id=?', [req.params.id], (e, row) => res.json(row));
        }
    );
});

app.delete('/api/vehicles/:id', (req, res) => {
    db.run('DELETE FROM vehicles WHERE id=?', [req.params.id], () => res.json({ ok: true }));
});

// ── RENTALS API ───────────────────────────────────────────────────────────────
app.get('/api/rentals', (req, res) => {
    db.all(`SELECT r.*, v.regNumber as vehicleReg, v.make as vehicleMake, v.model as vehicleModel, v.color as vehicleColor
            FROM rentals r LEFT JOIN vehicles v ON r.vehicleId = v.id
            ORDER BY r.createdAt DESC`, (err, rows) => res.json(rows || []));
});

app.get('/api/rentals/active', (req, res) => {
    db.all(`SELECT r.*, v.regNumber as vehicleReg, v.make as vehicleMake, v.model as vehicleModel
            FROM rentals r LEFT JOIN vehicles v ON r.vehicleId = v.id
            WHERE r.status = 'active'
            ORDER BY r.rentalDate ASC`, (err, rows) => res.json(rows || []));
});

// Add Rental (start of rental — no end data yet)
app.post('/api/rentals', (req, res) => {
    const id = uuidv4();
    const rentalNumber = genRentalNumber();
    const now = new Date().toISOString();
    const b = req.body;
    const dayRate = toNum(b.dayRate, 0);
    const extraKmRate = toNum(b.extraKmRate, 0);
    const depositPaid = toNum(b.depositPaid, 0);
    const startMileage = toInt(b.startMileage, 0);
    const normalizedEndMileage = (b.endMileage === undefined || b.endMileage === null || b.endMileage === '')
        ? startMileage
        : toInt(b.endMileage, startMileage);
    const addArr = Array.isArray(b.otherAdditions) ? b.otherAdditions : [];
    const dedArr = Array.isArray(b.otherDeductions) ? b.otherDeductions : [];
    const addJson = JSON.stringify(Array.isArray(b.otherAdditions) ? b.otherAdditions : []);
    const dedJson = JSON.stringify(Array.isArray(b.otherDeductions) ? b.otherDeductions : []);

    // If end date is provided, calculate fully; otherwise partial
    const hasEnd = b.rentalEndDate && b.endMileage;
    const c = hasEnd ? calcRental(b) : {};
    const openDays = calcDays(b.rentalDate, b.rentalEndDate || b.rentalDate);
    const openDayAmount = +(openDays * dayRate).toFixed(2);
    const openAllocatedKm = openDays * 100;
    const openActualKm = Math.max(0, normalizedEndMileage - startMileage);
    const openExtraKm = Math.max(0, openActualKm - openAllocatedKm);
    const openExtraKmCharge = +(openExtraKm * extraKmRate).toFixed(2);
    const openAdditionsTotal = +addArr.reduce((s, c2) => s + toNum(c2.amount, 0), 0).toFixed(2);
    const openDeductionsTotal = +dedArr.reduce((s, c2) => s + toNum(c2.amount, 0), 0).toFixed(2);
    const openChargesTotal = +(openDayAmount + openExtraKmCharge + openAdditionsTotal).toFixed(2);
    const openDepositRemaining = +(depositPaid - (openChargesTotal - openDeductionsTotal)).toFixed(2);

    db.run(
        `INSERT INTO rentals (id, rentalNumber, vehicleId, clientName, clientPhone, clientAddress, clientNIC,
         vehicle, rentalDate, rentalEndDate, days, dayRate, dayAmount, depositPaid, startMileage, endMileage,
         allocatedKm, actualKm, extraKm, extraKmRate, extraKmCharge, otherAdditions, otherDeductions,
         additionsTotal, deductionsTotal, chargesTotal, depositRemaining, status, createdAt, updatedAt)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [id, rentalNumber, b.vehicleId || null, b.clientName, b.clientPhone, b.clientAddress, b.clientNIC,
         b.vehicle, b.rentalDate, b.rentalEndDate || null,
         hasEnd ? c.days : openDays, dayRate, hasEnd ? c.dayAmount : openDayAmount,
         depositPaid, startMileage, normalizedEndMileage,
         hasEnd ? c.allocatedKm : openAllocatedKm, hasEnd ? c.actualKm : openActualKm,
         hasEnd ? c.extraKm : openExtraKm, extraKmRate, hasEnd ? c.extraKmCharge : openExtraKmCharge,
         addJson, dedJson,
         hasEnd ? c.additionsTotal : openAdditionsTotal, hasEnd ? c.deductionsTotal : openDeductionsTotal,
         hasEnd ? c.chargesTotal : openChargesTotal, hasEnd ? c.depositRemaining : openDepositRemaining,
         'active', now, now],
        function (err) {
            if (err) return res.status(400).json({ error: err.message });
            // Mark vehicle as rented
            if (b.vehicleId) db.run(`UPDATE vehicles SET status='rented', updatedAt=? WHERE id=?`, [now, b.vehicleId]);
            res.json({ id, rentalNumber });
        }
    );
});

// End Rental
app.post('/api/rentals/:id/end', (req, res) => {
    const now = new Date().toISOString();
    const b = req.body;
    const endPayload = {
        ...b,
        rentalEndDate: b.rentalEndDate || new Date().toISOString().slice(0, 10),
        endMileage: toInt(b.endMileage, toInt(b.startMileage, 0)),
        startMileage: toInt(b.startMileage, 0),
        dayRate: toNum(b.dayRate, 0),
        extraKmRate: toNum(b.extraKmRate, 0),
        depositPaid: toNum(b.depositPaid, 0),
    };
    const c = calcRental(endPayload);
    const addJson = JSON.stringify(Array.isArray(b.otherAdditions) ? b.otherAdditions : []);
    const dedJson = JSON.stringify(Array.isArray(b.otherDeductions) ? b.otherDeductions : []);

    db.run(
        `UPDATE rentals SET rentalEndDate=?, days=?, dayAmount=?, endMileage=?, allocatedKm=?, actualKm=?,
         extraKm=?, extraKmCharge=?, otherAdditions=?, otherDeductions=?, additionsTotal=?, deductionsTotal=?,
         chargesTotal=?, depositRemaining=?, status='ended', updatedAt=? WHERE id=?`,
        [endPayload.rentalEndDate, c.days, c.dayAmount, endPayload.endMileage, c.allocatedKm, c.actualKm,
         c.extraKm, c.extraKmCharge, addJson, dedJson, c.additionsTotal, c.deductionsTotal,
         c.chargesTotal, c.depositRemaining, now, req.params.id],
        function (err) {
            if (err) return res.status(400).json({ error: err.message });
            // Free up vehicle
            db.get('SELECT vehicleId FROM rentals WHERE id=?', [req.params.id], (e, row) => {
                if (row && row.vehicleId) db.run(`UPDATE vehicles SET status='available', updatedAt=? WHERE id=?`, [now, row.vehicleId]);
            });
            res.json({ ok: true, ...c });
        }
    );
});

app.put('/api/rentals/:id', (req, res) => {
    const now = new Date().toISOString();
    const b = req.body;
    const dayRate = toNum(b.dayRate, 0);
    const extraKmRate = toNum(b.extraKmRate, 0);
    const depositPaid = toNum(b.depositPaid, 0);
    const startMileage = toInt(b.startMileage, 0);
    const normalizedEndMileage = (b.endMileage === undefined || b.endMileage === null || b.endMileage === '')
        ? startMileage
        : toInt(b.endMileage, startMileage);
    const addArr = Array.isArray(b.otherAdditions) ? b.otherAdditions : [];
    const dedArr = Array.isArray(b.otherDeductions) ? b.otherDeductions : [];
    const hasEnd = b.rentalEndDate && b.endMileage;
    const c = hasEnd ? calcRental(b) : {};
    const openDays = calcDays(b.rentalDate, b.rentalEndDate || b.rentalDate);
    const openDayAmount = +(openDays * dayRate).toFixed(2);
    const openAllocatedKm = openDays * 100;
    const openActualKm = Math.max(0, normalizedEndMileage - startMileage);
    const openExtraKm = Math.max(0, openActualKm - openAllocatedKm);
    const openExtraKmCharge = +(openExtraKm * extraKmRate).toFixed(2);
    const openAdditionsTotal = +addArr.reduce((s, c2) => s + toNum(c2.amount, 0), 0).toFixed(2);
    const openDeductionsTotal = +dedArr.reduce((s, c2) => s + toNum(c2.amount, 0), 0).toFixed(2);
    const openChargesTotal = +(openDayAmount + openExtraKmCharge + openAdditionsTotal).toFixed(2);
    const openDepositRemaining = +(depositPaid - (openChargesTotal - openDeductionsTotal)).toFixed(2);
    const addJson = JSON.stringify(Array.isArray(b.otherAdditions) ? b.otherAdditions : []);
    const dedJson = JSON.stringify(Array.isArray(b.otherDeductions) ? b.otherDeductions : []);
    db.run(
        `UPDATE rentals SET vehicleId=?, clientName=?, clientPhone=?, clientAddress=?, clientNIC=?, vehicle=?,
         rentalDate=?, rentalEndDate=?, days=?, dayRate=?, dayAmount=?, depositPaid=?, startMileage=?,
         endMileage=?, allocatedKm=?, actualKm=?, extraKm=?, extraKmRate=?, extraKmCharge=?,
         otherAdditions=?, otherDeductions=?, additionsTotal=?, deductionsTotal=?, chargesTotal=?,
         depositRemaining=?, updatedAt=? WHERE id=?`,
        [b.vehicleId || null, b.clientName, b.clientPhone, b.clientAddress, b.clientNIC, b.vehicle,
         b.rentalDate, b.rentalEndDate || null, hasEnd ? c.days : openDays, dayRate,
         hasEnd ? c.dayAmount : openDayAmount, depositPaid, startMileage,
         normalizedEndMileage, hasEnd ? c.allocatedKm : openAllocatedKm, hasEnd ? c.actualKm : openActualKm,
         hasEnd ? c.extraKm : openExtraKm, extraKmRate, hasEnd ? c.extraKmCharge : openExtraKmCharge,
         addJson, dedJson, hasEnd ? c.additionsTotal : openAdditionsTotal, hasEnd ? c.deductionsTotal : openDeductionsTotal,
         hasEnd ? c.chargesTotal : openChargesTotal, hasEnd ? c.depositRemaining : openDepositRemaining, now, req.params.id],
        () => res.json({ id: req.params.id })
    );
});

app.delete('/api/rentals/:id', (req, res) => {
    db.get('SELECT vehicleId FROM rentals WHERE id=?', [req.params.id], (e, row) => {
        db.run('DELETE FROM rentals WHERE id=?', [req.params.id], () => {
            if (row && row.vehicleId) {
                const now = new Date().toISOString();
                db.run(`UPDATE vehicles SET status='available', updatedAt=? WHERE id=?`, [now, row.vehicleId]);
            }
            res.json({ ok: true });
        });
    });
});

// ── STATISTICS ────────────────────────────────────────────────────────────────
app.get('/api/statistics', (req, res) => {
    db.all('SELECT * FROM rentals', (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        const r2 = rows || [];
        const vehicleMap = {};
        const monthMap = {};
        const stats = {
            totalRentals: r2.length,
            activeRentals: r2.filter(r => r.status === 'active').length,
            endedRentals: r2.filter(r => r.status === 'ended').length,
            totalDayAmount: 0, totalExtraCharges: 0, totalAdditions: 0,
            totalDeductions: 0, totalEarned: 0, totalDeposit: 0,
            vehicles: [], monthly: []
        };
        r2.forEach(r => {
            const dayAmt = parseFloat(r.dayAmount) || 0;
            const exCharge = parseFloat(r.extraKmCharge) || 0;
            const addAmt = parseFloat(r.additionsTotal) || 0;
            const dedAmt = parseFloat(r.deductionsTotal) || 0;
            const earned = dayAmt + exCharge + addAmt - dedAmt;
            const deposit = parseFloat(r.depositPaid) || 0;
            stats.totalDayAmount += dayAmt;
            stats.totalExtraCharges += exCharge;
            stats.totalAdditions += addAmt;
            stats.totalDeductions += dedAmt;
            stats.totalEarned += earned;
            stats.totalDeposit += deposit;
            const vKey = (r.vehicle || 'Unknown').trim();
            if (!vehicleMap[vKey]) vehicleMap[vKey] = { vehicle: vKey, rentals: 0, dayAmount: 0, extraCharges: 0, additions: 0, deductions: 0, earned: 0 };
            vehicleMap[vKey].rentals++;
            vehicleMap[vKey].dayAmount += dayAmt;
            vehicleMap[vKey].extraCharges += exCharge;
            vehicleMap[vKey].additions += addAmt;
            vehicleMap[vKey].deductions += dedAmt;
            vehicleMap[vKey].earned += earned;
            // Monthly
            const mo = r.rentalDate ? r.rentalDate.slice(0, 7) : 'Unknown';
            if (!monthMap[mo]) monthMap[mo] = { month: mo, rentals: 0, earned: 0 };
            monthMap[mo].rentals++;
            monthMap[mo].earned += earned;
        });
        stats.vehicles = Object.values(vehicleMap).sort((a, b) => b.earned - a.earned);
        stats.monthly = Object.values(monthMap).sort((a, b) => a.month.localeCompare(b.month));
        res.json(stats);
    });
});

// ── EXPORT XLSX ───────────────────────────────────────────────────────────────
app.get('/api/rentals/export/xlsx', (req, res) => {
    db.all('SELECT * FROM rentals ORDER BY createdAt DESC', (err, rows) => {
        if (err) return res.status(500).json({ error: 'Failed to export' });
        const data = (rows || []).map(r => ({
            'Rental No': r.rentalNumber || r.id.slice(0, 8).toUpperCase(),
            'Status': r.status,
            'Client Name': r.clientName, 'Phone': r.clientPhone,
            'NIC': r.clientNIC, 'Address': r.clientAddress,
            'Vehicle': r.vehicle,
            'Rental Date': r.rentalDate, 'End Date': r.rentalEndDate || '-',
            'Days': r.days || '-',
            'Day Rate': r.dayRate, 'Day Amount': r.dayAmount || '-',
            'Start KM': r.startMileage, 'End KM': r.endMileage || '-',
            'Alloc KM': r.allocatedKm || '-', 'Actual KM': r.actualKm || '-',
            'Extra KM': r.extraKm || '-', 'Extra Rate': r.extraKmRate, 'Extra Charge': r.extraKmCharge || '-',
            'Additions': r.additionsTotal || 0, 'Deductions': r.deductionsTotal || 0,
            'Total Charges': r.chargesTotal || '-', 'Deposit Paid': r.depositPaid,
            'Balance': r.depositRemaining || '-',
            'Created': r.createdAt
        }));
        const wb = XLSX.utils.book_new();
        const ws = XLSX.utils.json_to_sheet(data);
        XLSX.utils.book_append_sheet(wb, ws, 'Rentals');
        const now = new Date().toISOString().slice(0, 10);
        const fileName = `rentals-export-${now}.xlsx`;
        const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
        return res.send(buffer);
    });
});

// ── PDF ───────────────────────────────────────────────────────────────────────
app.get('/api/rentals/:id/pdf', (req, res) => {
    db.get(
        `SELECT r.*,
                v.regNumber as vehicleReg,
                v.color as vehicleColor,
                v.year as vehicleYear
         FROM rentals r
         LEFT JOIN vehicles v ON r.vehicleId = v.id
         WHERE r.id = ?`,
        [req.params.id],
        (err, r) => {
            if (err) return res.status(500).json({ error: 'Database error' });
            if (!r) return res.status(404).json({ error: 'Rental not found' });

            const toNumber = (value) => {
                const n = Number(value);
                return Number.isFinite(n) ? n : 0;
            };

            const money = (value) => {
                return `Rs. ${toNumber(value).toLocaleString('en-LK', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2
                })}`;
            };

            const fmtDate = (value) => {
                if (!value) return '-';
                const d = new Date(value);
                if (Number.isNaN(d.getTime())) return String(value);
                return d.toLocaleDateString('en-GB');
            };

            const parseArr = (value) => {
                if (!value) return [];
                if (Array.isArray(value)) return value;

                try {
                    const parsed = JSON.parse(value);
                    return Array.isArray(parsed) ? parsed : [];
                } catch {
                    return [];
                }
            };

            const cleanText = (value, fallback = '-') => {
                if (value === undefined || value === null || value === '') return fallback;
                return String(value).replace(/\s+/g, ' ').trim();
            };

            const safeFilePart = (value, fallback = 'client') => {
                const safe = cleanText(value, fallback)
                    .replace(/[^a-z0-9\-_ ]/gi, '')
                    .trim();

                return safe || fallback;
            };

            const fieldNumber = (field, fallback = 0) => {
                const value = r[field];
                if (value === undefined || value === null || value === '') return fallback;
                return toNumber(value);
            };

            const rentalNo = cleanText(
                r.rentalNumber || String(r.id || '').slice(0, 8).toUpperCase(),
                'RECEIPT'
            );

            const safeClient = safeFilePart(r.clientName);
            const fileName = `Receipt-${safeFilePart(rentalNo, 'receipt')}-${safeClient}.pdf`;

            const pdfDir = path.join(__dirname, 'pdfs');
            const filePath = path.join(pdfDir, fileName);

            fs.mkdirSync(pdfDir, { recursive: true });

            const doc = new PDFDocument({
                size: 'A4',
                margin: 0,
                bufferPages: true,
                autoFirstPage: true
            });

            const stream = fs.createWriteStream(filePath);

            stream.on('finish', () => {
                res.download(filePath, fileName);
            });

            stream.on('error', () => {
                if (!res.headersSent) {
                    res.status(500).json({ error: 'Could not create PDF' });
                }
            });

            doc.pipe(stream);

            const page = {
                width: doc.page.width,
                height: doc.page.height,
                margin: 36,
                footer: 58
            };

            const left = page.margin;
            const right = page.width - page.margin;
            const usableWidth = right - left;

            const logoPath = path.join(
                __dirname,
                'public',
                'assets',
                'logo22 w-o bg.png'
            );

            const colors = {
                ink: '#111827',
                muted: '#6b7280',
                lightMuted: '#9ca3af',
                line: '#e5e7eb',
                panel: '#f9fafb',
                white: '#ffffff',
                black: '#0b0f19',
                red: '#dc2626',
                redDark: '#7f1d1d',
                blue: '#1d4ed8',
                blueSoft: '#eff6ff',
                green: '#166534',
                greenDark: '#14532d',
                greenSoft: '#f0fdf4',
                amber: '#92400e',
                amberSoft: '#fffbeb'
            };

            let y = 28;

            const textHeight = (font, size, text, width) => {
                doc.font(font).fontSize(size);

                return Math.ceil(
                    doc.heightOfString(cleanText(text), {
                        width,
                        lineGap: 1
                    })
                );
            };

            const drawFooter = () => {
                const fy = page.height - 48;

                doc.save();

                doc.strokeColor(colors.red)
                    .lineWidth(0.7)
                    .moveTo(left, fy - 12)
                    .lineTo(right, fy - 12)
                    .stroke();

                doc.fillColor(colors.muted)
                    .font('Helvetica')
                    .fontSize(7.5)
                    .text(
                        'This is a computer-generated receipt. Please contact JT Car Rentals for any discrepancies.',
                        left,
                        fy,
                        { width: usableWidth }
                    );

                doc.fillColor(colors.red)
                    .font('Helvetica-Bold')
                    .fontSize(8)
                    .text(
                        'Thank you for choosing JT Car Rentals.',
                        left,
                        fy + 15,
                        { width: usableWidth }
                    );

                doc.restore();
            };

            const drawContinuationHeader = () => {
                const headerH = 42;

                doc.roundedRect(left, y, usableWidth, headerH, 8)
                    .fill(colors.black);

                doc.fillColor(colors.white)
                    .font('Helvetica-Bold')
                    .fontSize(12)
                    .text('JT CAR RENTALS', left + 16, y + 9);

                doc.fillColor(colors.lightMuted)
                    .font('Helvetica')
                    .fontSize(8)
                    .text(`Receipt ${rentalNo} - continued`, left + 16, y + 25);

                doc.fillColor(colors.white)
                    .font('Helvetica-Bold')
                    .fontSize(8)
                    .text(fmtDate(r.createdAt), right - 116, y + 14, {
                        width: 100,
                        align: 'right'
                    });

                y += headerH + 18;
            };

            const ensureSpace = (heightNeeded) => {
                if (y + heightNeeded <= page.height - page.footer) return;

                drawFooter();
                doc.addPage();
                y = 28;
                drawContinuationHeader();
            };

            const drawHeader = () => {
                const headerH = 94;

                doc.roundedRect(left, y, usableWidth, headerH, 10)
                    .fill(colors.black);

                doc.rect(left, y + headerH - 7, usableWidth, 7)
                    .fill(colors.red);

                if (fs.existsSync(logoPath)) {
                    doc.image(logoPath, left + 15, y + 15, {
                        fit: [58, 58]
                    });
                } else {
                    doc.roundedRect(left + 16, y + 17, 54, 54, 8)
                        .strokeColor(colors.red)
                        .lineWidth(1)
                        .stroke();

                    doc.fillColor(colors.white)
                        .font('Helvetica-Bold')
                        .fontSize(14)
                        .text('JT', left + 31, y + 34);
                }

                doc.fillColor(colors.white)
                    .font('Helvetica-Bold')
                    .fontSize(22)
                    .text('JT CAR RENTALS', left + 90, y + 17, {
                        width: 280
                    });

                doc.fillColor('#f87171')
                    .font('Helvetica-Bold')
                    .fontSize(9)
                    .text('RENTAL RECEIPT & PAYMENT SUMMARY', left + 90, y + 46, {
                        width: 280
                    });

                doc.fillColor('#d1d5db')
                    .font('Helvetica')
                    .fontSize(8)
                    .text('Professional Vehicle Rental Services', left + 90, y + 62, {
                        width: 280
                    });

                const statusLabel = r.status === 'ended' ? 'COMPLETED' : 'ACTIVE';
                const metaX = right - 155;

                doc.fillColor(colors.lightMuted)
                    .font('Helvetica-Bold')
                    .fontSize(7.5)
                    .text('RECEIPT NO', metaX, y + 16);

                doc.fillColor(colors.white)
                    .font('Helvetica-Bold')
                    .fontSize(13)
                    .text(rentalNo, metaX, y + 28, {
                        width: 140,
                        align: 'left'
                    });

                doc.roundedRect(metaX, y + 50, 74, 16, 8)
                    .fill(r.status === 'ended' ? colors.green : colors.redDark);

                doc.fillColor(colors.white)
                    .font('Helvetica-Bold')
                    .fontSize(7)
                    .text(statusLabel, metaX, y + 55, {
                        width: 74,
                        align: 'center'
                    });

                doc.fillColor(colors.lightMuted)
                    .font('Helvetica')
                    .fontSize(7.5)
                    .text(`Issued: ${fmtDate(r.createdAt)}`, metaX, y + 72, {
                        width: 140
                    });

                y += headerH + 22;
            };

            const drawInfoSection = (title, rows, accentColor = colors.redDark) => {
                const sectionH = 24;
                const gap = 6;
                const padX = 16;
                const padY = 12;
                const rowGap = 8;
                const colGap = 24;

                const contentW = usableWidth - padX * 2;
                const colW = (contentW - colGap) / 2;
                const labelW = 84;

                const rowHeights = rows.map((row) => {
                    const heights = row.map((cell) => {
                        const isWide = cell.span === 2;
                        const blockW = isWide ? contentW : colW;
                        const valueW = blockW - labelW - 8;

                        return Math.max(
                            16,
                            textHeight('Helvetica', 8.8, cell.value, valueW)
                        );
                    });

                    return Math.max(...heights, 16);
                });

                const cardH =
                    padY * 2 +
                    rowHeights.reduce((a, b) => a + b, 0) +
                    rowGap * (rows.length - 1);

                ensureSpace(sectionH + gap + cardH + 14);

                doc.roundedRect(left, y, usableWidth, sectionH, 6)
                    .fill(accentColor);

                doc.fillColor(colors.white)
                    .font('Helvetica-Bold')
                    .fontSize(9.5)
                    .text(title.toUpperCase(), left + 14, y + 7);

                y += sectionH + gap;

                doc.roundedRect(left, y, usableWidth, cardH, 8)
                    .fill(colors.white);

                doc.rect(left, y, 4, cardH)
                    .fill(accentColor);

                doc.roundedRect(left, y, usableWidth, cardH, 8)
                    .strokeColor(colors.line)
                    .lineWidth(0.7)
                    .stroke();

                let rowY = y + padY;

                rows.forEach((row, rowIndex) => {
                    row.forEach((cell, colIndex) => {
                        const isWide = cell.span === 2;

                        const x = isWide
                            ? left + padX
                            : left + padX + colIndex * (colW + colGap);

                        const blockW = isWide ? contentW : colW;
                        const valueX = x + labelW;
                        const valueW = blockW - labelW - 8;

                        doc.fillColor(colors.muted)
                            .font('Helvetica-Bold')
                            .fontSize(7.6)
                            .text(`${cleanText(cell.label).toUpperCase()}:`, x, rowY + 1, {
                                width: labelW
                            });

                        doc.fillColor(colors.ink)
                            .font('Helvetica')
                            .fontSize(8.8)
                            .text(cleanText(cell.value), valueX, rowY, {
                                width: valueW,
                                lineGap: 1
                            });
                    });

                    rowY += rowHeights[rowIndex] + rowGap;
                });

                y += cardH + 14;
            };

            const drawChargesSection = (rows) => {
                const sectionH = 24;
                const gap = 6;
                const padY = 8;
                const amountW = 150;
                const labelW = usableWidth - amountW - 34;

                const rowHeights = rows.map((row) => {
                    return Math.max(
                        24,
                        textHeight(
                            row.bold ? 'Helvetica-Bold' : 'Helvetica',
                            8.8,
                            row.label,
                            labelW
                        ) + 10
                    );
                });

                const tableH =
                    padY * 2 + rowHeights.reduce((a, b) => a + b, 0);

                ensureSpace(sectionH + gap + tableH + 16);

                doc.roundedRect(left, y, usableWidth, sectionH, 6)
                    .fill(colors.redDark);

                doc.fillColor(colors.white)
                    .font('Helvetica-Bold')
                    .fontSize(9.5)
                    .text('CHARGES BREAKDOWN', left + 14, y + 7);

                y += sectionH + gap;

                doc.roundedRect(left, y, usableWidth, tableH, 8)
                    .fill(colors.white);

                let rowY = y + padY;

                rows.forEach((row, index) => {
                    const h = rowHeights[index];

                    const bg = row.bg || (index % 2 === 0 ? colors.panel : colors.white);
                    const color = row.color || colors.ink;

                    doc.rect(left + 1, rowY, usableWidth - 2, h)
                        .fill(bg);

                    doc.fillColor(color)
                        .font(row.bold ? 'Helvetica-Bold' : 'Helvetica')
                        .fontSize(8.8)
                        .text(row.label, left + 12, rowY + 7, {
                            width: labelW,
                            lineGap: 1
                        });

                    doc.fillColor(color)
                        .font('Helvetica-Bold')
                        .fontSize(8.8)
                        .text(row.value, right - amountW - 12, rowY + 7, {
                            width: amountW,
                            align: 'right'
                        });

                    if (index < rows.length - 1) {
                        doc.strokeColor(colors.line)
                            .lineWidth(0.5)
                            .moveTo(left + 10, rowY + h)
                            .lineTo(right - 10, rowY + h)
                            .stroke();
                    }

                    rowY += h;
                });

                doc.roundedRect(left, y, usableWidth, tableH, 8)
                    .strokeColor(colors.line)
                    .lineWidth(0.7)
                    .stroke();

                y += tableH + 16;
            };

            const drawBalanceBox = (balance) => {
                const boxH = 48;

                ensureSpace(boxH + 16);

                const isOwed = balance < 0;
                const bg = isOwed ? colors.redDark : colors.greenDark;
                const accent = isOwed ? '#ef4444' : '#22c55e';

                const label = isOwed
                    ? 'AMOUNT DUE FROM CUSTOMER'
                    : 'BALANCE / REFUND TO CUSTOMER';

                doc.roundedRect(left, y, usableWidth, boxH, 9)
                    .fill(bg);

                doc.rect(left, y, 5, boxH)
                    .fill(accent);

                doc.fillColor(colors.white)
                    .font('Helvetica-Bold')
                    .fontSize(10)
                    .text(label, left + 18, y + 12);

                doc.fillColor('#d1fae5')
                    .font('Helvetica')
                    .fontSize(7.5)
                    .text(
                        isOwed
                            ? 'Customer has an outstanding balance.'
                            : 'Refund amount after final rental charges.',
                        left + 18,
                        y + 28
                    );

                doc.fillColor(colors.white)
                    .font('Helvetica-Bold')
                    .fontSize(15)
                    .text(money(Math.abs(balance)), right - 180, y + 15, {
                        width: 160,
                        align: 'right'
                    });

                y += boxH + 18;
            };

            const addPageNumbers = () => {
                const range = doc.bufferedPageRange();

                for (let i = range.start; i < range.start + range.count; i++) {
                    doc.switchToPage(i);

                    doc.fillColor(colors.lightMuted)
                        .font('Helvetica')
                        .fontSize(7)
                        .text(`Page ${i + 1} of ${range.count}`, right - 80, page.height - 31, {
                            width: 80,
                            align: 'right'
                        });
                }
            };

            const days = fieldNumber('days');
            const dayRate = fieldNumber('dayRate');
            const extraKm = fieldNumber('extraKm');
            const extraKmRate = fieldNumber('extraKmRate');

            const dayAmount = fieldNumber('dayAmount', dayRate * days);
            const extraKmCharge = fieldNumber('extraKmCharge', extraKm * extraKmRate);

            const additions = parseArr(r.otherAdditions);
            const deductions = parseArr(r.otherDeductions);

            const additionsTotal = fieldNumber(
                'additionsTotal',
                additions.reduce((sum, item) => sum + toNumber(item.amount), 0)
            );

            const deductionsTotal = fieldNumber(
                'deductionsTotal',
                deductions.reduce((sum, item) => sum + toNumber(item.amount), 0)
            );

            const chargesTotal = fieldNumber(
                'chargesTotal',
                dayAmount + extraKmCharge + additionsTotal
            );

            const depositPaid = fieldNumber('depositPaid');

            const balance = fieldNumber(
                'depositRemaining',
                depositPaid - chargesTotal + deductionsTotal
            );

            drawHeader();

            drawInfoSection('Customer Details', [
                [
                    { label: 'Full Name', value: r.clientName },
                    { label: 'NIC', value: r.clientNIC }
                ],
                [
                    { label: 'Phone', value: r.clientPhone },
                    { label: 'Rental No', value: rentalNo }
                ],
                [
                    { label: 'Address', value: r.clientAddress, span: 2 }
                ]
            ]);

            drawInfoSection(
                'Vehicle & Rental Details',
                [
                    [
                        { label: 'Vehicle', value: r.vehicle },
                        { label: 'Reg. Number', value: r.vehicleReg || '-' }
                    ],
                    [
                        { label: 'Rental Start', value: fmtDate(r.rentalDate) },
                        {
                            label: 'Rental End',
                            value: r.rentalEndDate ? fmtDate(r.rentalEndDate) : 'Ongoing'
                        }
                    ],
                    [
                        {
                            label: 'Total Days',
                            value: days ? `${days} day(s)` : '-'
                        },
                        {
                            label: 'Allocated KM',
                            value: r.allocatedKm
                                ? `${r.allocatedKm} km (${days || 0} x 100)`
                                : '-'
                        }
                    ],
                    [
                        {
                            label: 'Start Mileage',
                            value: r.startMileage ? `${r.startMileage} km` : '-'
                        },
                        {
                            label: 'End Mileage',
                            value: r.endMileage ? `${r.endMileage} km` : '-'
                        }
                    ],
                    [
                        {
                            label: 'Actual KM',
                            value: r.actualKm ? `${r.actualKm} km` : '-'
                        },
                        {
                            label: 'Extra KM',
                            value: extraKm ? `${extraKm} km` : '0 km'
                        }
                    ]
                ],
                colors.blue
            );

            const chargeRows = [
                {
                    label: `Day rate (${money(dayRate)} x ${days || 0} day(s))`,
                    value: money(dayAmount)
                },
                {
                    label: `Extra KM charge (${extraKm || 0} km x ${money(extraKmRate)})`,
                    value: money(extraKmCharge)
                }
            ];

            additions.forEach((item, index) => {
                chargeRows.push({
                    label: `Add: ${cleanText(item.label, `Addition ${index + 1}`)}`,
                    value: money(item.amount),
                    bg: colors.blueSoft,
                    color: '#1e3a8a'
                });
            });

            if (additions.length > 0) {
                chargeRows.push({
                    label: 'Additions subtotal',
                    value: money(additionsTotal),
                    bg: '#dbeafe',
                    color: colors.blue,
                    bold: true
                });
            }

            chargeRows.push({
                label: 'Subtotal charges',
                value: money(chargesTotal),
                bg: '#fee2e2',
                color: '#991b1b',
                bold: true
            });

            deductions.forEach((item, index) => {
                chargeRows.push({
                    label: `Deduct: ${cleanText(item.label, `Deduction ${index + 1}`)}`,
                    value: `- ${money(item.amount)}`,
                    bg: colors.amberSoft,
                    color: colors.amber
                });
            });

            if (deductions.length > 0) {
                chargeRows.push({
                    label: 'Total deductions',
                    value: `- ${money(deductionsTotal)}`,
                    bg: '#fde68a',
                    color: colors.amber,
                    bold: true
                });
            }

            chargeRows.push({
                label: 'Deposit paid',
                value: money(depositPaid),
                bg: colors.greenSoft,
                color: colors.green,
                bold: true
            });

            drawChargesSection(chargeRows);

            drawBalanceBox(balance);

            drawFooter();
            addPageNumbers();

            doc.end();
        }
    );
});

app.listen(PORT, '0.0.0.0', () => {
    const lanIp = getLanIp();
    console.log(`\n🚗 JT Car Rentals v4 → http://localhost:${PORT}\n📱 Mobile  → http://${lanIp}:${PORT}\n`);
});
