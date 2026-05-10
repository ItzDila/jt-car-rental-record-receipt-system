const { useState, useEffect, useCallback } = React;
const API = window.location.origin + '/api';

// ─── UTILS ────────────────────────────────────────────────────────────────────
const money = (v) => `Rs. ${Number(v || 0).toFixed(2)}`;
const calcDays = (s, e) => s && e ? Math.max(1, Math.ceil((new Date(e) - new Date(s)) / 86400000)) : 0;

const calcFull = (f, oa, od) => {
    const days = calcDays(f.rentalDate, f.rentalEndDate);
    const dayAmt = days * parseFloat(f.dayRate || 0);
    const allocKm = days * 100;
    const actKm = parseInt(f.endMileage || 0) - parseInt(f.startMileage || 0);
    const exKm = Math.max(0, actKm - allocKm);
    const exCharge = exKm * parseFloat(f.extraKmRate || 0);
    const deposit = parseFloat(f.depositPaid || 0);
    const addTotal = (oa || []).reduce((s, c) => s + (parseFloat(c.amount) || 0), 0);
    const dedTotal = (od || []).reduce((s, c) => s + (parseFloat(c.amount) || 0), 0);
    const chargesTotal = dayAmt + exCharge + addTotal;
    const total = chargesTotal - dedTotal;
    const depRem = deposit - total;
    return { days, dayAmount: dayAmt, allocatedKm: allocKm, actualKm: actKm, extraKm: exKm, extraKmCharge: exCharge, additionsTotal: addTotal, deductionsTotal: dedTotal, chargesTotal, depositRemaining: depRem };
};

// ─── STYLE TOKENS ─────────────────────────────────────────────────────────────
const S = {
    input: 'w-full px-3 py-2.5 border border-zinc-700 bg-zinc-900 text-zinc-100 rounded-lg focus:ring-2 focus:ring-red-600 focus:border-red-600 focus:outline-none placeholder-zinc-500 text-sm',
    inputSm: 'px-3 py-2 border border-zinc-700 bg-zinc-900 text-zinc-100 rounded-lg focus:ring-2 focus:ring-red-600 focus:border-red-600 focus:outline-none placeholder-zinc-500 text-sm',
    label: 'block text-xs font-semibold text-zinc-400 mb-1 uppercase tracking-wide',
    primaryBtn: 'w-full bg-gradient-to-r from-red-700 to-red-900 hover:from-red-600 hover:to-red-800 text-white font-bold py-3 rounded-lg text-sm border border-red-600 shadow-lg transition-all duration-200',
    secondaryBtn: 'bg-zinc-800 hover:bg-zinc-700 text-zinc-100 px-4 py-2 rounded-lg border border-zinc-600 text-sm font-semibold transition-all duration-200',
    dangerBtn: 'bg-zinc-900 hover:bg-red-950 text-red-400 border border-red-800 px-3 py-1.5 rounded-md text-xs font-semibold transition-all duration-200',
    editBtn: 'bg-zinc-800 hover:bg-zinc-700 text-blue-300 border border-blue-800 px-3 py-1.5 rounded-md text-xs font-semibold transition-all duration-200',
    pdfBtn: 'bg-red-950 hover:bg-red-900 text-red-200 border border-red-700 px-3 py-1.5 rounded-md text-xs font-semibold transition-all duration-200',
    greenBtn: 'bg-emerald-900 hover:bg-emerald-800 text-emerald-200 border border-emerald-700 px-3 py-1.5 rounded-md text-xs font-semibold transition-all duration-200',
    card: 'bg-zinc-900 border border-zinc-800 rounded-xl p-5',
    sectionCard: 'bg-zinc-900/60 border border-zinc-800 rounded-xl p-5 mb-5',
};

// ─── STAT CARD ────────────────────────────────────────────────────────────────
const StatCard = ({ label, value, sub, color = 'red', icon }) => {
    const colors = { red: 'from-red-900/50 to-zinc-900 border-red-800', green: 'from-emerald-900/50 to-zinc-900 border-emerald-800', blue: 'from-blue-900/50 to-zinc-900 border-blue-800', yellow: 'from-yellow-900/50 to-zinc-900 border-yellow-800', purple: 'from-purple-900/50 to-zinc-900 border-purple-800' };
    const textColors = { red: 'text-red-400', green: 'text-emerald-400', blue: 'text-blue-400', yellow: 'text-yellow-400', purple: 'text-purple-400' };
    return (
        <div className={`bg-gradient-to-br ${colors[color]} border rounded-xl p-5 card-hover`}>
            <div className="flex items-start justify-between mb-2">
                <p className="text-xs text-zinc-400 uppercase tracking-wider font-semibold">{label}</p>
                {icon && <span className="text-xl">{icon}</span>}
            </div>
            <p className={`text-3xl font-bold ${textColors[color]}`}>{value}</p>
            {sub && <p className="text-xs text-zinc-500 mt-1">{sub}</p>}
        </div>
    );
};

// ─── CALC SUMMARY PANEL ───────────────────────────────────────────────────────
const CalcPanel = ({ calc, form }) => (
    <div className="bg-gradient-to-br from-zinc-950 to-zinc-900 border-2 border-zinc-700 rounded-xl p-5 mb-5">
        <h3 className="text-sm font-bold text-zinc-300 mb-4 uppercase tracking-wider">Live Calculation Summary</h3>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-4">
            {[
                { l: 'Days', v: calc.days, c: 'text-zinc-200' },
                { l: 'Alloc. KM', v: `${calc.allocatedKm} km`, c: 'text-green-400' },
                { l: 'Actual KM', v: `${calc.actualKm} km`, c: 'text-blue-400' },
                { l: 'Extra KM', v: `${calc.extraKm} km`, c: 'text-purple-400' },
                { l: 'Day Amount', v: money(calc.dayAmount), c: 'text-zinc-200' },
                { l: 'Extra Charge', v: money(calc.extraKmCharge), c: 'text-orange-400' },
            ].map(({ l, v, c }) => (
                <div key={l} className="bg-zinc-900 rounded-lg p-3 border border-zinc-700">
                    <p className="text-xs text-zinc-500 mb-1">{l}</p>
                    <p className={`text-lg font-bold ${c}`}>{v}</p>
                </div>
            ))}
        </div>
        <div className="grid grid-cols-3 gap-3">
            <div className="bg-zinc-900 rounded-lg p-3 border border-blue-800">
                <p className="text-xs text-zinc-500 mb-1">Additions</p>
                <p className="text-lg font-bold text-blue-400">+{money(calc.additionsTotal)}</p>
            </div>
            <div className="bg-zinc-900 rounded-lg p-3 border border-yellow-800">
                <p className="text-xs text-zinc-500 mb-1">Deductions</p>
                <p className="text-lg font-bold text-yellow-400">−{money(calc.deductionsTotal)}</p>
            </div>
            <div className="bg-zinc-900 rounded-lg p-3 border border-red-800">
                <p className="text-xs text-zinc-500 mb-1">Total Charges</p>
                <p className="text-lg font-bold text-red-400">{money(calc.chargesTotal)}</p>
            </div>
        </div>
        {calc.days > 0 && (
            <div className={`mt-4 rounded-lg p-4 border-2 ${calc.depositRemaining >= 0 ? 'bg-emerald-950 border-emerald-700' : 'bg-red-950 border-red-700'}`}>
                <div className="flex items-center justify-between">
                    <div>
                        <p className="text-xs font-semibold text-zinc-400 uppercase tracking-wide">{calc.depositRemaining >= 0 ? 'Balance / Refund' : 'Amount Customer Owes'}</p>
                        <p className={`text-3xl font-bold mt-1 ${calc.depositRemaining >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                            {money(Math.abs(calc.depositRemaining))}
                        </p>
                    </div>
                    <span className="text-4xl">{calc.depositRemaining >= 0 ? '✅' : '⚠️'}</span>
                </div>
                <p className="text-xs text-zinc-400 mt-2">
                    {money(calc.dayAmount)} (day) + {money(calc.extraKmCharge)} (extra km){calc.additionsTotal > 0 ? ` + ${money(calc.additionsTotal)} (additions)` : ''} = {money(calc.chargesTotal)}{calc.deductionsTotal > 0 ? ` − ${money(calc.deductionsTotal)} (deductions)` : ''} − {money(parseFloat(form.depositPaid || 0))} (deposit)
                </p>
            </div>
        )}
    </div>
);

// ─── ADDITIONS / DEDUCTIONS BLOCK ─────────────────────────────────────────────
const ChargesBlock = ({ title, icon, color, items, onAdd, onRemove, onChange, total, totalLabel }) => {
    const borderMap = { blue: 'border-blue-900', yellow: 'border-yellow-900' };
    const titleMap = { blue: 'text-blue-300', yellow: 'text-yellow-300' };
    const btnMap = { blue: 'bg-blue-900 hover:bg-blue-800 border-blue-700', yellow: 'bg-yellow-900 hover:bg-yellow-800 border-yellow-700' };
    const totalMap = { blue: 'text-blue-300', yellow: 'text-yellow-300' };
    return (
        <div className={`bg-zinc-900/60 border-2 ${borderMap[color]} rounded-xl p-5 mb-5`}>
            <div className="flex items-center justify-between mb-4">
                <h3 className={`text-sm font-bold ${titleMap[color]} uppercase tracking-wider`}>{icon} {title}</h3>
                <button type="button" onClick={onAdd} className={`${btnMap[color]} text-white px-3 py-1.5 rounded-lg border text-xs font-bold transition-all duration-200`}>＋ Add</button>
            </div>
            {items.length === 0 ? (
                <p className="text-zinc-600 text-sm italic">None added yet. Click ＋ Add to include items.</p>
            ) : (
                <div className="space-y-2">
                    {items.map((c, i) => (
                        <div key={i} className="flex gap-2 items-center">
                            <input type="text" placeholder="Description (e.g. Fuel, Damage, Discount)" value={c.label} onChange={e => onChange(i, 'label', e.target.value)} className={`flex-1 ${S.inputSm}`} />
                            <input type="number" placeholder="Amount" step="0.01" value={c.amount} onChange={e => onChange(i, 'amount', e.target.value)} className={`w-32 ${S.inputSm}`} />
                            <button type="button" onClick={() => onRemove(i)} className="text-red-500 hover:text-red-400 font-bold text-lg px-1">✕</button>
                        </div>
                    ))}
                    <p className={`text-right text-sm font-semibold pt-2 border-t border-zinc-700 ${totalMap[color]}`}>{totalLabel}: {color === 'blue' ? '+' : '−'}{money(total)}</p>
                </div>
            )}
        </div>
    );
};

// ─── MODAL ────────────────────────────────────────────────────────────────────
const Modal = ({ title, onClose, children }) => (
    <div className="modal-backdrop" onClick={e => e.target === e.currentTarget && onClose()}>
        <div className="modal-box">
            <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-800">
                <h2 className="text-lg font-bold text-zinc-100">{title}</h2>
                <button onClick={onClose} className="text-zinc-500 hover:text-zinc-200 text-2xl font-bold leading-none">×</button>
            </div>
            <div className="px-6 py-5">{children}</div>
        </div>
    </div>
);

// ─── VEHICLE FORM ─────────────────────────────────────────────────────────────
const VehicleForm = ({ initial, onSave, onClose }) => {
    const blank = { regNumber: '', make: '', model: '', year: '', color: '', fuelType: 'Petrol', status: 'available', notes: '' };
    const [form, setForm] = useState(initial || blank);
    const handle = e => setForm(f => ({ ...f, [e.target.name]: e.target.value }));
    const submit = async () => {
        if (!form.regNumber || !form.make || !form.model) { alert('Reg Number, Make and Model are required.'); return; }
        await onSave(form);
        onClose();
    };
    return (
        <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
                <div><label className={S.label}>Reg. Number *</label><input name="regNumber" value={form.regNumber} onChange={handle} placeholder="e.g. WP-CAB-1234" className={S.input} /></div>
                <div><label className={S.label}>Status</label>
                    <select name="status" value={form.status} onChange={handle} className={S.input}>
                        <option value="available">Available</option><option value="rented">Rented</option><option value="maintenance">Maintenance</option>
                    </select>
                </div>
                <div><label className={S.label}>Make *</label><input name="make" value={form.make} onChange={handle} placeholder="e.g. Toyota" className={S.input} /></div>
                <div><label className={S.label}>Model *</label><input name="model" value={form.model} onChange={handle} placeholder="e.g. Aqua" className={S.input} /></div>
                <div><label className={S.label}>Year</label><input name="year" value={form.year} onChange={handle} placeholder="e.g. 2020" className={S.input} /></div>
                <div><label className={S.label}>Color</label><input name="color" value={form.color} onChange={handle} placeholder="e.g. White" className={S.input} /></div>
                <div className="col-span-2"><label className={S.label}>Fuel Type</label>
                    <select name="fuelType" value={form.fuelType} onChange={handle} className={S.input}>
                        <option>Petrol</option><option>Diesel</option><option>Hybrid</option><option>Electric</option>
                    </select>
                </div>
            </div>
            <div><label className={S.label}>Notes</label><textarea name="notes" value={form.notes} onChange={handle} placeholder="Any notes about this vehicle..." rows={2} className={S.input} /></div>
            <div className="flex gap-3 pt-2">
                <button onClick={submit} className={S.primaryBtn}>Save Vehicle</button>
                <button onClick={onClose} className={S.secondaryBtn}>Cancel</button>
            </div>
        </div>
    );
};

// ─── EDIT RENTAL MODAL ───────────────────────────────────────────────────────
const EditRentalModal = ({ rental, onSave, onClose }) => {
    const [form, setForm] = useState({
        clientName: rental.clientName || '',
        clientPhone: rental.clientPhone || '',
        clientAddress: rental.clientAddress || '',
        clientNIC: rental.clientNIC || '',
        vehicle: rental.vehicle || '',
        rentalDate: rental.rentalDate || '',
        rentalEndDate: rental.rentalEndDate || '',
        dayRate: rental.dayRate || '',
        startMileage: rental.startMileage || '',
        extraKmRate: rental.extraKmRate || '',
        depositPaid: rental.depositPaid || '',
    });
    const [submitting, setSubmitting] = useState(false);
    const handle = e => setForm(f => ({ ...f, [e.target.name]: e.target.value }));

    const submit = async () => {
        if (!form.clientName || !form.vehicle) { alert('Name and vehicle are required.'); return; }
        setSubmitting(true);
        try {
            await onSave(form);
            onClose();
        } catch (e) { alert('Error: ' + e.message); setSubmitting(false); }
    };

    return (
        <Modal title={`✏️ Edit Rental — ${rental.clientName}`} onClose={onClose}>
            <div className="space-y-4 max-h-96 overflow-y-auto">
                <div className="grid grid-cols-2 gap-3">
                    <div><label className={S.label}>Full Name *</label><input name="clientName" value={form.clientName} onChange={handle} className={S.input} /></div>
                    <div><label className={S.label}>Phone</label><input name="clientPhone" value={form.clientPhone} onChange={handle} className={S.input} /></div>
                    <div><label className={S.label}>NIC</label><input name="clientNIC" value={form.clientNIC} onChange={handle} className={S.input} /></div>
                    <div><label className={S.label}>Address</label><input name="clientAddress" value={form.clientAddress} onChange={handle} className={S.input} /></div>
                    <div className="col-span-2"><label className={S.label}>Vehicle Description *</label><input name="vehicle" value={form.vehicle} onChange={handle} className={S.input} /></div>
                    <div><label className={S.label}>Start Date</label><input type="date" name="rentalDate" value={form.rentalDate} onChange={handle} className={S.input} /></div>
                    <div><label className={S.label}>End Date</label><input type="date" name="rentalEndDate" value={form.rentalEndDate} onChange={handle} className={S.input} /></div>
                    <div><label className={S.label}>Start Mileage (KM)</label><input type="number" name="startMileage" value={form.startMileage} onChange={handle} className={S.input} /></div>
                    <div><label className={S.label}>Day Rate (Rs.)</label><input type="number" name="dayRate" step="0.01" value={form.dayRate} onChange={handle} className={S.input} /></div>
                    <div><label className={S.label}>Extra KM Rate (Rs.)</label><input type="number" name="extraKmRate" step="0.01" value={form.extraKmRate} onChange={handle} className={S.input} /></div>
                    <div><label className={S.label}>Deposit Paid (Rs.)</label><input type="number" name="depositPaid" step="0.01" value={form.depositPaid} onChange={handle} className={S.input} /></div>
                </div>
                <div className="flex gap-3 pt-2 border-t border-zinc-700">
                    <button onClick={submit} disabled={submitting} className={S.primaryBtn}>{submitting ? 'Saving…' : '✅ Save Changes'}</button>
                    <button onClick={onClose} className={S.secondaryBtn}>Cancel</button>
                </div>
            </div>
        </Modal>
    );
};

// ─── END RENTAL MODAL ─────────────────────────────────────────────────────
const EndRentalModal = ({ rental, onEnd, onClose }) => {
    const [form, setForm] = useState({
        rentalDate: rental.rentalDate,
        rentalEndDate: new Date().toISOString().slice(0, 10),
        dayRate: '',
        startMileage: rental.startMileage,
        endMileage: '',
        extraKmRate: '',
        depositPaid: '',
    });
    const [oa, setOa] = useState([]);
    const [od, setOd] = useState([]);
    const [submitting, setSubmitting] = useState(false);

    const calc = calcFull(form, oa, od);
    const handle = e => setForm(f => ({ ...f, [e.target.name]: e.target.value }));

    const submit = async () => {
        if (!form.rentalEndDate || !form.endMileage) { alert('End date and end mileage are required.'); return; }
        if (parseInt(form.endMileage) < parseInt(form.startMileage)) { alert('End mileage must be greater than start mileage.'); return; }
        setSubmitting(true);
        try {
            await onEnd({ ...form, otherAdditions: oa, otherDeductions: od });
            onClose();
        } catch (e) { alert('Error: ' + e.message); setSubmitting(false); }
    };

    return (
        <Modal title={`🏁 End Rental — ${rental.clientName}`} onClose={onClose}>
            <div className="space-y-4">
                {/* Rental info banner */}
                <div className="bg-zinc-800 rounded-lg p-3 border border-zinc-700 text-sm">
                    <div className="grid grid-cols-2 gap-1 text-zinc-300">
                        <span><span className="text-zinc-500">Rental No:</span> <strong className="text-red-300">{rental.rentalNumber || rental.id.slice(0, 8).toUpperCase()}</strong></span>
                        <span><span className="text-zinc-500">NIC:</span> {rental.clientNIC}</span>
                        <span><span className="text-zinc-500">Vehicle:</span> {rental.vehicle}</span>
                        <span><span className="text-zinc-500">Start KM:</span> {rental.startMileage}</span>
                        <span><span className="text-zinc-500">Start Date:</span> {rental.rentalDate}</span>
                        <span><span className="text-zinc-500">Deposit:</span> {money(rental.depositPaid)}</span>
                    </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                    <div><label className={S.label}>End Date *</label><input type="date" name="rentalEndDate" value={form.rentalEndDate} onChange={handle} className={S.input} /></div>
                    <div><label className={S.label}>End Mileage (KM) *</label><input type="number" name="endMileage" value={form.endMileage} onChange={handle} placeholder="End KM reading" className={S.input} /></div>
                    <div><label className={S.label}>Day Rate (Rs.)</label><input type="number" name="dayRate" step="0.01" value={form.dayRate} onChange={handle} className={S.input} /></div>
                    <div><label className={S.label}>Extra KM Rate (Rs.)</label><input type="number" name="extraKmRate" step="0.01" value={form.extraKmRate} onChange={handle} className={S.input} /></div>
                </div>

                <ChargesBlock title="Additional Charges" icon="➕" color="blue" items={oa} total={calc.additionsTotal} totalLabel="Additions Total"
                    onAdd={() => setOa(a => [...a, { label: '', amount: '' }])}
                    onRemove={i => setOa(a => a.filter((_, idx) => idx !== i))}
                    onChange={(i, f, v) => setOa(a => a.map((c, idx) => idx === i ? { ...c, [f]: v } : c))} />

                <ChargesBlock title="Deductions / Discounts" icon="➖" color="yellow" items={od} total={calc.deductionsTotal} totalLabel="Deductions Total"
                    onAdd={() => setOd(a => [...a, { label: '', amount: '' }])}
                    onRemove={i => setOd(a => a.filter((_, idx) => idx !== i))}
                    onChange={(i, f, v) => setOd(a => a.map((c, idx) => idx === i ? { ...c, [f]: v } : c))} />

                {form.endMileage && form.rentalEndDate && <CalcPanel calc={calc} form={form} />}

                <div className="flex gap-3 pt-2">
                    <button onClick={submit} disabled={submitting} className={S.primaryBtn}>{submitting ? 'Processing…' : '🏁 Confirm End Rental'}</button>
                    <button onClick={onClose} className={S.secondaryBtn}>Cancel</button>
                </div>
            </div>
        </Modal>
    );
};

// ─── MAIN APP ─────────────────────────────────────────────────────────────────
function App() {
    const [tab, setTab] = useState('add');
    const [rentals, setRentals] = useState([]);
    const [vehicles, setVehicles] = useState([]);
    const [stats, setStats] = useState(null);
    const [search, setSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState('all');
    const [endModal, setEndModal] = useState(null);
    const [vehicleModal, setVehicleModal] = useState(null); // null | 'add' | vehicleObj
    const [editRentalModal, setEditRentalModal] = useState(null);
    const [toast, setToast] = useState(null);

    // Add Rental form
    const blankForm = { vehicleId: '', clientName: '', clientPhone: '', clientAddress: '', clientNIC: '', vehicle: '', rentalDate: new Date().toISOString().slice(0, 10), rentalEndDate: '', dayRate: '', startMileage: '', extraKmRate: '', depositPaid: '' };
    const [form, setForm] = useState(blankForm);
    const [oa, setOa] = useState([]);
    const [od, setOd] = useState([]);
    const [submitting, setSubmitting] = useState(false);

    const calc = calcFull(form, oa, od);

    const showToast = (msg, type = 'success') => {
        setToast({ msg, type });
        setTimeout(() => setToast(null), 3000);
    };

    const load = useCallback(async () => {
        try {
            const [rRes, vRes, sRes] = await Promise.all([fetch(`${API}/rentals`), fetch(`${API}/vehicles`), fetch(`${API}/statistics`)]);
            setRentals(await rRes.json());
            setVehicles(await vRes.json());
            setStats(await sRes.json());
        } catch (e) { console.error(e); }
    }, []);

    useEffect(() => { load(); }, [load]);

    // When a vehicle is selected from dropdown, auto-fill name + rates
    const handleVehicleSelect = (vehicleId) => {
        const v = vehicles.find(v => v.id === vehicleId);
        if (v) {
            setForm(f => ({
                ...f, vehicleId,
                vehicle: `${v.make} ${v.model}${v.year ? ' ' + v.year : ''}${v.color ? ' (' + v.color + ')' : ''} — ${v.regNumber}`,
            }));
        } else {
            setForm(f => ({ ...f, vehicleId }));
        }
    };

    const handleChange = (e) => {
        const f = { ...form, [e.target.name]: e.target.value };
        if (e.target.name === 'vehicleId') { handleVehicleSelect(e.target.value); return; }
        setForm(f);
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setSubmitting(true);
        try {
            const res = await fetch(`${API}/rentals`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ...form, otherAdditions: oa, otherDeductions: od })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Server error');
            showToast(`✅ Rental ${data.rentalNumber} created!`);
            setForm(blankForm); setOa([]); setOd([]);
            await load();
            setTab('view');
        } catch (err) { alert('Error: ' + err.message); }
        setSubmitting(false);
    };

    const handleEndRental = async (id, endData) => {
        const res = await fetch(`${API}/rentals/${id}/end`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(endData)
        });
        if (!res.ok) throw new Error('Failed to end rental');
        showToast('🏁 Rental ended successfully!');
        await load();
    };

    const handleSaveEditRental = async (id, editData) => {
        const res = await fetch(`${API}/rentals/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(editData)
        });
        if (!res.ok) throw new Error('Failed to save rental');
        showToast('✅ Rental updated successfully!');
        await load();
    };

    const deleteRental = async (id) => {
        if (!confirm('Delete this rental permanently?')) return;
        await fetch(`${API}/rentals/${id}`, { method: 'DELETE' });
        showToast('🗑️ Rental deleted.', 'warning');
        await load();
    };

    const saveVehicle = async (data) => {
        const isEdit = vehicleModal && typeof vehicleModal === 'object' && vehicleModal.id;
        const url = isEdit ? `${API}/vehicles/${vehicleModal.id}` : `${API}/vehicles`;
        const method = isEdit ? 'PUT' : 'POST';
        const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
        if (!res.ok) { const d = await res.json(); throw new Error(d.error || 'Failed to save'); }
        showToast(isEdit ? '✅ Vehicle updated!' : '✅ Vehicle added!');
        await load();
    };

    const deleteVehicle = async (id) => {
        if (!confirm('Delete this vehicle?')) return;
        await fetch(`${API}/vehicles/${id}`, { method: 'DELETE' });
        showToast('🗑️ Vehicle deleted.', 'warning');
        await load();
    };

    const filtered = rentals.filter(r => {
        const q = search.toLowerCase();
        const matchSearch = !q || r.clientName?.toLowerCase().includes(q) || r.clientNIC?.toLowerCase().includes(q) || r.vehicle?.toLowerCase().includes(q) || (r.rentalNumber || '').toLowerCase().includes(q);
        const matchStatus = statusFilter === 'all' || r.status === statusFilter;
        return matchSearch && matchStatus;
    });

    // ─── TABS ─────────────────────────────────────────────────────────────────
    const tabs = [
        { id: 'add', label: '＋ Add Rental', icon: '📋' },
        { id: 'end', label: '🏁 End Rental', icon: '🏁' },
        { id: 'view', label: '📂 View Rentals', icon: '📂' },
        { id: 'analytics', label: '📊 Analytics', icon: '📊' },
        { id: 'vehicles', label: '🚗 Vehicles', icon: '🚗' },
    ];

    const availVehicles = vehicles.filter(v => v.status === 'available');
    const activeRentals = rentals.filter(r => r.status === 'active');

    return (
        <div className="min-h-screen bg-zinc-950 text-zinc-100">

            {/* TOAST */}
            {toast && (
                <div className={`fixed top-4 right-4 z-50 px-5 py-3 rounded-xl text-sm font-semibold shadow-2xl border transition-all ${toast.type === 'warning' ? 'bg-yellow-900 border-yellow-700 text-yellow-100' : 'bg-emerald-900 border-emerald-700 text-emerald-100'}`}>
                    {toast.msg}
                </div>
            )}

            {/* MODALS */}
            {endModal && <EndRentalModal rental={endModal} onClose={() => setEndModal(null)} onEnd={(data) => handleEndRental(endModal.id, data)} />}
            {editRentalModal && <EditRentalModal rental={editRentalModal} onClose={() => setEditRentalModal(null)} onSave={(data) => handleSaveEditRental(editRentalModal.id, data)} />}
            {vehicleModal !== null && (
                <Modal title={vehicleModal === 'add' ? '🚗 Add New Vehicle' : '✏️ Edit Vehicle'} onClose={() => setVehicleModal(null)}>
                    <VehicleForm initial={typeof vehicleModal === 'object' ? vehicleModal : null} onSave={saveVehicle} onClose={() => setVehicleModal(null)} />
                </Modal>
            )}

            {/* HEADER */}
            <nav className="bg-gradient-to-r from-zinc-950 via-red-950 to-zinc-950 border-b border-zinc-800 sticky top-0 z-40 shadow-2xl">
                <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-red-700 rounded-full flex items-center justify-center text-xl font-black">J</div>
                        <div>
                            <h1 className="text-xl font-black text-white tracking-tight">JT CAR RENTALS</h1>
                            <p className="text-xs text-zinc-500">Management System</p>
                        </div>
                    </div>
                    <div className="hidden md:flex items-center gap-3 text-xs text-zinc-400">
                        <span className="bg-zinc-900 px-3 py-1 rounded-full border border-zinc-700">🚗 {vehicles.length} vehicles</span>
                        <span className="bg-zinc-900 px-3 py-1 rounded-full border border-zinc-700">📋 {rentals.length} rentals</span>
                        <span className="bg-emerald-950 px-3 py-1 rounded-full border border-emerald-800 text-emerald-300">{activeRentals.length} active</span>
                    </div>
                </div>
            </nav>

            {/* TABS */}
            <div className="bg-zinc-950 border-b border-zinc-800 sticky top-[60px] z-30 overflow-x-auto">
                <div className="max-w-7xl mx-auto px-4 flex">
                    {tabs.map(t => (
                        <button key={t.id} onClick={() => setTab(t.id)}
                            className={`px-4 py-3.5 text-sm font-semibold whitespace-nowrap transition-all duration-150 ${tab === t.id ? 'tab-active' : 'tab-inactive'}`}>
                            {t.label}
                        </button>
                    ))}
                </div>
            </div>

            <div className="max-w-7xl mx-auto p-4 md:p-6">

                {/* ── ADD RENTAL ─────────────────────────────────────────── */}
                {tab === 'add' && (
                    <div className="fade max-w-3xl mx-auto">
                        <div className="flex items-center gap-3 mb-6">
                            <div className="w-10 h-10 bg-red-900 rounded-xl flex items-center justify-center text-xl">📋</div>
                            <div>
                                <h2 className="text-2xl font-black text-white">Add New Rental</h2>
                                <p className="text-xs text-zinc-500">Fill in customer and vehicle details to start a new rental</p>
                            </div>
                        </div>

                        <form onSubmit={handleSubmit} className="space-y-5">
                            {/* CUSTOMER */}
                            <div className={S.sectionCard}>
                                <h3 className="text-xs font-bold text-red-400 uppercase tracking-widest mb-4">👤 Customer Information</h3>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                    <div><label className={S.label}>Full Name *</label><input name="clientName" value={form.clientName} onChange={handleChange} required placeholder="Customer full name" className={S.input} /></div>
                                    <div><label className={S.label}>Phone *</label><input name="clientPhone" type="tel" value={form.clientPhone} onChange={handleChange} required placeholder="e.g. 071 000 0000" className={S.input} /></div>
                                    <div><label className={S.label}>NIC Number *</label><input name="clientNIC" value={form.clientNIC} onChange={handleChange} required placeholder="National ID Card No." className={S.input} /></div>
                                    <div className="md:col-span-1"><label className={S.label}>Address *</label><input name="clientAddress" value={form.clientAddress} onChange={handleChange} required placeholder="Customer address" className={S.input} /></div>
                                </div>
                            </div>

                            {/* VEHICLE */}
                            <div className={S.sectionCard}>
                                <h3 className="text-xs font-bold text-blue-400 uppercase tracking-widest mb-4">🚗 Vehicle Selection</h3>
                                <div className="mb-3">
                                    <label className={S.label}>Select from Fleet</label>
                                    <select name="vehicleId" value={form.vehicleId} onChange={handleChange} className={S.input}>
                                        <option value="">— Choose a vehicle from fleet (optional) —</option>
                                        {availVehicles.map(v => (
                                            <option key={v.id} value={v.id}>{v.make} {v.model} {v.year || ''} — {v.regNumber}{v.color ? ' (' + v.color + ')' : ''}</option>
                                        ))}
                                    </select>
                                    {availVehicles.length === 0 && <p className="text-xs text-yellow-500 mt-1">⚠ No available vehicles in fleet. Add vehicles in the Vehicles tab.</p>}
                                </div>
                                <div>
                                    <label className={S.label}>Vehicle Description *</label>
                                    <input name="vehicle" value={form.vehicle} onChange={handleChange} required placeholder="e.g. Toyota Aqua 2020 (White)" className={S.input} />
                                    <p className="text-xs text-zinc-600 mt-1">Auto-filled when selecting from fleet. You can edit.</p>
                                </div>
                                <div className="grid grid-cols-2 gap-3 mt-3">
                                    <div className="col-span-2"><label className={S.label}>Start Mileage (KM) *</label><input name="startMileage" type="number" value={form.startMileage} onChange={handleChange} required placeholder="Current odometer reading" className={S.input} /></div>
                                </div>
                            </div>

                            {/* DATES */}
                            <div className={S.sectionCard}>
                                <h3 className="text-xs font-bold text-green-400 uppercase tracking-widest mb-4">📅 Rental Period</h3>
                                <div className="grid grid-cols-2 gap-3">
                                    <div><label className={S.label}>Rental Start Date *</label><input type="date" name="rentalDate" value={form.rentalDate} onChange={handleChange} required className={S.input} /></div>
                                    <div><label className={S.label}>Expected End Date</label><input type="date" name="rentalEndDate" value={form.rentalEndDate} onChange={handleChange} className={S.input} /></div>
                                </div>
                                {calc.days > 0 && <p className="text-xs text-green-400 mt-2 font-semibold">📅 {calc.days} day(s) · {calc.allocatedKm} km allocated</p>}
                            </div>

                            {/* CHARGES */}
                            <div className={S.sectionCard}>
                                <h3 className="text-xs font-bold text-yellow-400 uppercase tracking-widest mb-4">💰 Rates & Deposit</h3>
                                <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                                    <div><label className={S.label}>Day Rate (Rs.) *</label><input name="dayRate" type="number" step="0.01" value={form.dayRate} onChange={handleChange} required placeholder="0.00" className={S.input} /></div>
                                    <div><label className={S.label}>Extra KM Rate (Rs.) *</label><input name="extraKmRate" type="number" step="0.01" value={form.extraKmRate} onChange={handleChange} required placeholder="0.00" className={S.input} /></div>
                                    <div className="col-span-2 md:col-span-1"><label className={S.label}>Deposit Paid (Rs.)</label><input name="depositPaid" type="number" step="0.01" value={form.depositPaid} onChange={handleChange} placeholder="0.00" className={S.input} /></div>
                                </div>
                            </div>

                            <ChargesBlock title="Other Additions" icon="➕" color="blue" items={oa} total={calc.additionsTotal} totalLabel="Additions Total"
                                onAdd={() => setOa(a => [...a, { label: '', amount: '' }])}
                                onRemove={i => setOa(a => a.filter((_, idx) => idx !== i))}
                                onChange={(i, f, v) => setOa(a => a.map((c, idx) => idx === i ? { ...c, [f]: v } : c))} />

                            <ChargesBlock title="Deductions / Discounts" icon="➖" color="yellow" items={od} total={calc.deductionsTotal} totalLabel="Deductions Total"
                                onAdd={() => setOd(a => [...a, { label: '', amount: '' }])}
                                onRemove={i => setOd(a => a.filter((_, idx) => idx !== i))}
                                onChange={(i, f, v) => setOd(a => a.map((c, idx) => idx === i ? { ...c, [f]: v } : c))} />

                            {(form.endMileage && form.rentalEndDate) && <CalcPanel calc={calc} form={form} />}

                            <button type="submit" disabled={submitting} className={S.primaryBtn}>
                                {submitting ? '⏳ Creating Rental…' : '✅ Create Rental'}
                            </button>
                        </form>
                    </div>
                )}

                {/* ── END RENTAL ─────────────────────────────────────────── */}
                {tab === 'end' && (
                    <div className="fade">
                        <div className="flex items-center gap-3 mb-6">
                            <div className="w-10 h-10 bg-emerald-900 rounded-xl flex items-center justify-center text-xl">🏁</div>
                            <div>
                                <h2 className="text-2xl font-black text-white">End Rental</h2>
                                <p className="text-xs text-zinc-500">Select an active rental to finalise and calculate the bill</p>
                            </div>
                        </div>

                        {activeRentals.length === 0 ? (
                            <div className="text-center py-20">
                                <div className="text-6xl mb-4">🎉</div>
                                <p className="text-zinc-400 text-lg font-semibold">No active rentals</p>
                                <p className="text-zinc-600 text-sm mt-1">All rentals have been ended.</p>
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                {activeRentals.map(r => (
                                    <div key={r.id} className="bg-zinc-900 border border-zinc-700 rounded-xl p-5 card-hover">
                                        <div className="flex items-start justify-between mb-3">
                                            <div>
                                                <p className="font-bold text-white text-base">{r.clientName}</p>
                                                <p className="text-xs text-zinc-500">{r.clientNIC}</p>
                                            </div>
                                            <span className="status-active text-xs px-2 py-1 rounded-full font-bold">ACTIVE</span>
                                        </div>
                                        <div className="space-y-1.5 text-sm text-zinc-400 mb-4">
                                            <p>🆔 <span className="text-red-300 font-mono font-semibold">{r.rentalNumber || r.id.slice(0, 8).toUpperCase()}</span></p>
                                            <p>🚗 {r.vehicle}</p>
                                            <p>📅 Started: <span className="text-zinc-300">{r.rentalDate}</span></p>
                                            <p>📍 Start KM: <span className="text-zinc-300">{r.startMileage}</span></p>
                                            <p>💰 Deposit: <span className="text-zinc-300">{money(r.depositPaid)}</span></p>
                                        </div>
                                        <button onClick={() => setEndModal(r)} className="w-full bg-emerald-900 hover:bg-emerald-800 text-emerald-100 border border-emerald-700 py-2 rounded-lg text-sm font-bold transition-all duration-200">
                                            🏁 End This Rental
                                        </button>
                                        <button onClick={() => setEditRentalModal(r)} className="w-full bg-blue-900 hover:bg-blue-800 text-blue-100 border border-blue-700 py-2 rounded-lg text-sm font-bold transition-all duration-200 mt-2">
                                            ✏️ Edit Details
                                        </button>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                )}

                {/* ── VIEW RENTALS ───────────────────────────────────────── */}
                {tab === 'view' && (
                    <div className="fade">
                        <div className="flex flex-col sm:flex-row sm:items-center gap-3 mb-5">
                            <div className="flex items-center gap-3 flex-1">
                                <div className="w-10 h-10 bg-blue-900 rounded-xl flex items-center justify-center text-xl">📂</div>
                                <div>
                                    <h2 className="text-2xl font-black text-white">View Rentals</h2>
                                    <p className="text-xs text-zinc-500">{rentals.length} total · {activeRentals.length} active</p>
                                </div>
                            </div>
                            <a href={`${API}/rentals/export/xlsx`} className="flex items-center gap-2 bg-zinc-800 hover:bg-zinc-700 text-white px-4 py-2 rounded-lg border border-zinc-600 font-semibold text-sm transition-all duration-200 whitespace-nowrap">
                                ⬇️ Export XLSX
                            </a>
                        </div>

                        <div className="flex flex-col sm:flex-row gap-3 mb-5">
                            <input type="text" placeholder="Search by name, NIC, vehicle or rental no…" value={search} onChange={e => setSearch(e.target.value)} className={`${S.inputSm} flex-1`} />
                            <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className={`${S.inputSm} sm:w-40`}>
                                <option value="all">All Status</option>
                                <option value="active">Active</option>
                                <option value="ended">Ended</option>
                            </select>
                        </div>

                        {filtered.length === 0 ? (
                            <div className="text-center py-20 text-zinc-600">
                                <div className="text-5xl mb-3">📭</div>
                                <p>No rentals found</p>
                            </div>
                        ) : (
                            <div className="overflow-x-auto rounded-xl border border-zinc-800">
                                <table className="w-full text-sm">
                                    <thead>
                                        <tr className="bg-gradient-to-r from-red-950 to-zinc-900 text-zinc-300 text-xs uppercase tracking-wide">
                                            <th className="px-4 py-3 text-left">Rental No</th>
                                            <th className="px-4 py-3 text-left">Customer</th>
                                            <th className="px-4 py-3 text-left">Vehicle</th>
                                            <th className="px-4 py-3 text-center">Period</th>
                                            <th className="px-4 py-3 text-right">Charges</th>
                                            <th className="px-4 py-3 text-right">Deposit</th>
                                            <th className="px-4 py-3 text-right">Balance</th>
                                            <th className="px-4 py-3 text-center">Status</th>
                                            <th className="px-4 py-3 text-center">Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {filtered.map((r, idx) => (
                                            <tr key={r.id} className={`border-b border-zinc-800/60 hover:bg-zinc-900/80 transition-colors ${idx % 2 === 0 ? '' : 'bg-zinc-900/20'}`}>
                                                <td className="px-4 py-3">
                                                    <span className="font-mono text-xs text-red-300 font-semibold">{r.rentalNumber || r.id.slice(0, 8).toUpperCase()}</span>
                                                </td>
                                                <td className="px-4 py-3">
                                                    <p className="font-semibold text-zinc-100">{r.clientName}</p>
                                                    <p className="text-xs text-zinc-500">{r.clientNIC} · {r.clientPhone}</p>
                                                </td>
                                                <td className="px-4 py-3 text-zinc-300 text-xs">{r.vehicle}</td>
                                                <td className="px-4 py-3 text-center text-xs text-zinc-400">
                                                    <span>{r.rentalDate}</span>
                                                    {r.rentalEndDate && <><br/><span className="text-zinc-600">→ {r.rentalEndDate}</span></>}
                                                    {r.days && <span className="block text-zinc-500">{r.days}d</span>}
                                                </td>
                                                <td className="px-4 py-3 text-right font-semibold text-zinc-200">
                                                    {r.chargesTotal ? money(r.chargesTotal) : <span className="text-zinc-600 text-xs">—</span>}
                                                </td>
                                                <td className="px-4 py-3 text-right text-zinc-400">{money(r.depositPaid)}</td>
                                                <td className="px-4 py-3 text-right">
                                                    {r.depositRemaining !== null && r.depositRemaining !== undefined ? (
                                                        <span className={`font-bold ${parseFloat(r.depositRemaining) >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                                                            {money(Math.abs(parseFloat(r.depositRemaining)))}
                                                            <span className="block text-xs font-normal text-zinc-600">{parseFloat(r.depositRemaining) >= 0 ? 'refund' : 'owes'}</span>
                                                        </span>
                                                    ) : <span className="text-zinc-600 text-xs">—</span>}
                                                </td>
                                                <td className="px-4 py-3 text-center">
                                                    <span className={`text-xs px-2 py-1 rounded-full font-bold ${r.status === 'active' ? 'status-active' : 'status-ended'}`}>
                                                        {r.status === 'active' ? 'ACTIVE' : 'ENDED'}
                                                    </span>
                                                </td>
                                                <td className="px-4 py-3">
                                                    <div className="flex gap-1.5 justify-center">
                                                        {r.status === 'active' && (
                                                            <>
                                                                <button onClick={() => setEndModal(r)} className={S.greenBtn}>🏁 End</button>
                                                                <button onClick={() => setEditRentalModal(r)} className={S.editBtn}>✏️ Edit</button>
                                                            </>
                                                        )}
                                                        <a href={`${API}/rentals/${r.id}/pdf`} className={S.pdfBtn}>📄 PDF</a>
                                                        <button onClick={() => deleteRental(r.id)} className={S.dangerBtn}>🗑</button>
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                )}

                {/* ── ANALYTICS ──────────────────────────────────────────── */}
                {tab === 'analytics' && stats && (
                    <div className="fade space-y-6">
                        <div className="flex items-center gap-3 mb-6">
                            <div className="w-12 h-12 bg-gradient-to-br from-purple-900 to-purple-800 rounded-xl flex items-center justify-center text-2xl shadow-lg">📊</div>
                            <div>
                                <h2 className="text-3xl font-black text-white">Business Analytics</h2>
                                <p className="text-sm text-zinc-400">Real-time performance metrics and insights</p>
                            </div>
                        </div>

                        {/* KPI Cards */}
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                            <StatCard label="Total Revenue" value={money(stats.totalEarned)} sub={`${stats.totalRentals} rentals`} icon="💰" color="green" />
                            <StatCard label="Active Rentals" value={stats.activeRentals} sub={`${stats.endedRentals} completed`} icon="🔄" color="red" />
                            <StatCard label="Fleet Utilization" value={`${Math.round((rentals.length > 0 ? (stats.activeRentals / rentals.length) * 100 : 0))}%`} sub={`${availVehicles.length} available vehicles`} icon="🚗" color="blue" />
                            <StatCard label="Avg. Daily Rate" value={money(stats.totalRentals > 0 ? (stats.totalDayAmount / stats.totalRentals) : 0)} sub="Per rental average" icon="💵" color="yellow" />
                        </div>

                        {/* Revenue Overview */}
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div className={`${S.card} border-2 border-emerald-800 bg-gradient-to-br from-emerald-950/30 to-zinc-900`}>
                                <p className="text-xs text-emerald-400 uppercase tracking-widest font-bold mb-2">Total Deposits</p>
                                <p className="text-3xl font-black text-emerald-300">{money(stats.totalDeposit)}</p>
                                <p className="text-xs text-zinc-500 mt-2">Collected from customers</p>
                            </div>
                            <div className={`${S.card} border-2 border-orange-800 bg-gradient-to-br from-orange-950/30 to-zinc-900`}>
                                <p className="text-xs text-orange-400 uppercase tracking-widest font-bold mb-2">Extra KM Revenue</p>
                                <p className="text-3xl font-black text-orange-300">{money(stats.totalExtraCharges)}</p>
                                <p className="text-xs text-zinc-500 mt-2">Beyond allocated kilometers</p>
                            </div>
                            <div className={`${S.card} border-2 border-blue-800 bg-gradient-to-br from-blue-950/30 to-zinc-900`}>
                                <p className="text-xs text-blue-400 uppercase tracking-widest font-bold mb-2">Additions & Extras</p>
                                <p className="text-3xl font-black text-blue-300">{money(stats.totalAdditions)}</p>
                                <p className="text-xs text-zinc-500 mt-2">Additional charges collected</p>
                            </div>
                        </div>

                        {/* Vehicle Breakdown */}
                        {stats.vehicles && stats.vehicles.length > 0 && (
                            <div className="bg-gradient-to-br from-zinc-900 to-zinc-950 border-2 border-zinc-800 rounded-xl overflow-hidden shadow-lg">
                                <div className="px-6 py-5 border-b border-zinc-800 bg-gradient-to-r from-red-950/50 to-zinc-900">
                                    <h3 className="text-lg font-bold text-white flex items-center gap-2">🚗 Revenue by Vehicle</h3>
                                    <p className="text-xs text-zinc-500 mt-1">Performance breakdown of each vehicle in fleet</p>
                                </div>
                                <div className="overflow-x-auto">
                                    <table className="w-full text-sm">
                                        <thead>
                                            <tr className="bg-zinc-800/80 text-zinc-300 text-xs uppercase tracking-wide">
                                                <th className="px-5 py-4 text-left font-bold">Vehicle</th>
                                                <th className="px-5 py-4 text-center font-bold">Rentals</th>
                                                <th className="px-5 py-4 text-right font-bold">Day Amount</th>
                                                <th className="px-5 py-4 text-right font-bold">Extra KM</th>
                                                <th className="px-5 py-4 text-right font-bold text-blue-400">Additions</th>
                                                <th className="px-5 py-4 text-right font-bold text-yellow-400">Deductions</th>
                                                <th className="px-5 py-4 text-right font-bold text-emerald-400">Total</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {stats.vehicles.map((v, i) => (
                                                <tr key={i} className="border-t border-zinc-800/50 hover:bg-zinc-800/40 transition-colors">
                                                    <td className="px-5 py-4 font-semibold text-zinc-100">{v.vehicle}</td>
                                                    <td className="px-5 py-4 text-center">
                                                        <span className="inline-block bg-zinc-800 px-3 py-1 rounded-full text-zinc-300 font-bold">{v.rentals}</span>
                                                    </td>
                                                    <td className="px-5 py-4 text-right text-zinc-300">{money(v.dayAmount)}</td>
                                                    <td className="px-5 py-4 text-right text-zinc-300">{money(v.extraCharges)}</td>
                                                    <td className="px-5 py-4 text-right text-blue-400 font-semibold">{money(v.additions)}</td>
                                                    <td className="px-5 py-4 text-right text-yellow-400 font-semibold">{money(v.deductions)}</td>
                                                    <td className="px-5 py-4 text-right font-bold text-emerald-400 text-base">{money(v.earned)}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                        <tfoot>
                                            <tr className="bg-gradient-to-r from-zinc-900 to-zinc-950 border-t-2 border-zinc-700 font-bold text-sm">
                                                <td className="px-5 py-4 text-zinc-200">Total</td>
                                                <td className="px-5 py-4 text-center text-zinc-200">{stats.totalRentals}</td>
                                                <td className="px-5 py-4 text-right text-zinc-200">{money(stats.totalDayAmount)}</td>
                                                <td className="px-5 py-4 text-right text-zinc-200">{money(stats.totalExtraCharges)}</td>
                                                <td className="px-5 py-4 text-right text-blue-300">{money(stats.totalAdditions)}</td>
                                                <td className="px-5 py-4 text-right text-yellow-300">{money(stats.totalDeductions)}</td>
                                                <td className="px-5 py-4 text-right text-emerald-300 text-base">{money(stats.totalEarned)}</td>
                                            </tr>
                                        </tfoot>
                                    </table>
                                </div>
                            </div>
                        )}

                        {/* Monthly */}
                        {stats.monthly && stats.monthly.length > 0 && (
                            <div className="bg-gradient-to-br from-zinc-900 to-zinc-950 border-2 border-zinc-800 rounded-xl overflow-hidden shadow-lg">
                                <div className="px-6 py-5 border-b border-zinc-800 bg-gradient-to-r from-blue-950/50 to-zinc-900">
                                    <h3 className="text-lg font-bold text-white flex items-center gap-2">📅 Monthly Revenue</h3>
                                    <p className="text-xs text-zinc-500 mt-1">Performance trends over time</p>
                                </div>
                                <div className="overflow-x-auto">
                                    <table className="w-full text-sm">
                                        <thead>
                                            <tr className="bg-zinc-800/80 text-zinc-300 text-xs uppercase tracking-wide">
                                                <th className="px-5 py-4 text-left font-bold">Month</th>
                                                <th className="px-5 py-4 text-center font-bold">Rentals</th>
                                                <th className="px-5 py-4 text-right font-bold">Avg. Per Rental</th>
                                                <th className="px-5 py-4 text-right font-bold text-emerald-400">Total Revenue</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {stats.monthly.map((m, i) => (
                                                <tr key={i} className="border-t border-zinc-800/50 hover:bg-zinc-800/40 transition-colors">
                                                    <td className="px-5 py-4 font-semibold text-zinc-100">{m.month}</td>
                                                    <td className="px-5 py-4 text-center">
                                                        <span className="inline-block bg-zinc-800 px-3 py-1 rounded-full text-zinc-300 font-bold">{m.rentals}</span>
                                                    </td>
                                                    <td className="px-5 py-4 text-right text-zinc-300">{money(m.rentals > 0 ? m.earned / m.rentals : 0)}</td>
                                                    <td className="px-5 py-4 text-right font-bold text-emerald-400 text-base">{money(m.earned)}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {/* ── VEHICLES ───────────────────────────────────────────── */}
                {tab === 'vehicles' && (
                    <div className="fade">
                        <div className="flex flex-col sm:flex-row sm:items-center gap-3 mb-5">
                            <div className="flex items-center gap-3 flex-1">
                                <div className="w-10 h-10 bg-zinc-800 rounded-xl flex items-center justify-center text-xl">🚗</div>
                                <div><h2 className="text-2xl font-black text-white">Fleet Management</h2><p className="text-xs text-zinc-500">{vehicles.length} vehicles · {availVehicles.length} available</p></div>
                            </div>
                            <button onClick={() => setVehicleModal('add')} className="flex items-center gap-2 bg-red-800 hover:bg-red-700 text-white px-4 py-2 rounded-lg border border-red-600 font-semibold text-sm transition-all duration-200">
                                ＋ Add Vehicle
                            </button>
                        </div>

                        {vehicles.length === 0 ? (
                            <div className="text-center py-20">
                                <div className="text-6xl mb-4">🚗</div>
                                <p className="text-zinc-400 text-lg font-semibold">No vehicles in fleet</p>
                                <p className="text-zinc-600 text-sm mt-1 mb-6">Add vehicles to assign them to rentals.</p>
                                <button onClick={() => setVehicleModal('add')} className="bg-red-800 hover:bg-red-700 text-white px-6 py-3 rounded-xl border border-red-600 font-bold text-sm transition-all duration-200">＋ Add First Vehicle</button>
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                {vehicles.map(v => (
                                    <div key={v.id} className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 card-hover">
                                        <div className="flex items-start justify-between mb-3">
                                            <div>
                                                <p className="font-black text-white text-base">{v.make} {v.model}</p>
                                                <p className="text-xs text-zinc-500">{v.year || '—'}{v.color ? ' · ' + v.color : ''}</p>
                                            </div>
                                            <span className={`text-xs px-2 py-1 rounded-full font-bold ${v.status === 'available' ? 'status-available' : v.status === 'rented' ? 'status-rented' : 'status-maintenance'}`}>
                                                {v.status.toUpperCase()}
                                            </span>
                                        </div>
                                        <div className="space-y-1.5 text-sm text-zinc-400 mb-4">
                                            <p>🔖 <span className="text-zinc-300 font-mono font-semibold">{v.regNumber}</span></p>
                                            <p>⛽ {v.fuelType}</p>
                                            {v.notes && <p className="text-zinc-600 italic text-xs">{v.notes}</p>}
                                        </div>
                                        <div className="flex gap-2">
                                            <button onClick={() => setVehicleModal(v)} className={`flex-1 ${S.editBtn}`}>✏️ Edit</button>
                                            <button onClick={() => deleteVehicle(v.id)} className={S.dangerBtn}>🗑</button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                )}

            </div>

            {/* FOOTER */}
            <div className="border-t border-zinc-900 mt-10 py-4 text-center text-xs text-zinc-700">
                JT Car Rentals Management System v4.0
            </div>
        </div>
    );
}

ReactDOM.render(<App />, document.getElementById('root'));
