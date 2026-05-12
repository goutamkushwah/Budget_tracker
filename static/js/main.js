/* =============================================
   Expense Tracker — main.js
   ============================================= */

/* ---------- Category color maps ---------- */
const CAT_COLORS = {
  Food:          '#1D9E75',
  Transport:     '#378ADD',
  Shopping:      '#D4537E',
  Health:        '#639922',
  Bills:         '#BA7517',
  Entertainment: '#7F77DD',
  Other:         '#888780'
};

const CAT_BG = {
  Food:          '#E1F5EE',
  Transport:     '#E6F1FB',
  Shopping:      '#FBEAF0',
  Health:        '#EAF3DE',
  Bills:         '#FAEEDA',
  Entertainment: '#EEEDFE',
  Other:         '#F1EFE8'
};

const CAT_TXT = {
  Food:          '#085041',
  Transport:     '#0C447C',
  Shopping:      '#72243E',
  Health:        '#27500A',
  Bills:         '#633806',
  Entertainment: '#3C3489',
  Other:         '#444441'
};

/* ---------- State ---------- */
let allExpenses = [];
let budgets     = {};
let pieInst, lineInst;

/* ---------- Helpers ---------- */

/** Format a number as Indian rupee string */
function fmt(n) {
  return '₹' + Math.round(n).toLocaleString('en-IN');
}

/** Show a brief toast notification */
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 2500);
}

/* ---------- Month Selector ---------- */

/** Populate the month dropdown with last 6 months */
function initMonthSel() {
  const sel = document.getElementById('monthSel');
  const now  = new Date();

  for (let i = 0; i < 6; i++) {
    const d   = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const val = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const lbl = d.toLocaleString('default', { month: 'long', year: 'numeric' });

    const o   = document.createElement('option');
    o.value   = val;
    o.textContent = lbl;
    sel.appendChild(o);
  }
}

/** Return currently selected YYYY-MM string */
function selectedMonth() {
  return document.getElementById('monthSel').value;
}

/** Return expenses belonging to the selected month */
function filteredExpenses() {
  const m = selectedMonth();
  return allExpenses.filter(e => e.date.startsWith(m));
}

/* ---------- Data Loading ---------- */

/** Fetch all expenses and budgets from the Flask API, then render */
async function loadData() {
  const [expRes, budRes] = await Promise.all([
    fetch('/api/expenses'),
    fetch('/api/budgets')
  ]);
  allExpenses = await expRes.json();
  budgets     = await budRes.json();
  render();
}

/* ---------- Render ---------- */

/** Main render: metrics, budget bar, list, charts */
function render() {
  const exps   = filteredExpenses();
  const total  = exps.reduce((s, e) => s + e.amount, 0);
  const m      = selectedMonth();
  const budget = budgets[m] || 0;
  const remain = budget - total;

  /* -- Metric cards -- */
  document.getElementById('mTotal').textContent  = fmt(total);
  document.getElementById('mBudget').textContent = fmt(budget);

  const remEl       = document.getElementById('mRemain');
  remEl.textContent = fmt(Math.abs(remain));
  remEl.className   = 'val ' + (remain < 0 ? 'over' : remain > 0 ? 'good' : '');

  /* -- Budget progress bar -- */
  const pct  = budget > 0 ? Math.min(100, (total / budget) * 100) : 0;
  const fill = document.getElementById('barFill');
  fill.style.width = pct.toFixed(1) + '%';
  fill.className   = 'bar-fill ' + (pct >= 100 ? 'over' : pct >= 80 ? 'warn' : 'ok');

  document.getElementById('barLabel').textContent =
    budget > 0 ? `${Math.round(pct)}% of budget used` : 'No budget set';
  document.getElementById('barAmt').textContent =
    budget > 0 ? `${fmt(total)} / ${fmt(budget)}` : '';

  document.getElementById('budgetInput').value = budget || '';

  renderList(exps);
  renderCharts(exps);
}

/* ---------- Expense List ---------- */

/** Render the expense rows inside #expList */
function renderList(exps) {
  const el = document.getElementById('expList');

  if (!exps.length) {
    el.innerHTML = '<div class="empty">No expenses this month yet.</div>';
    return;
  }

  const sorted = [...exps].sort((a, b) => b.date.localeCompare(a.date));

  el.innerHTML = sorted.map(e => `
    <div class="exp-row">
      <span class="exp-name" title="${e.name}">${e.name}</span>
      <span>
        <span class="cat-badge"
          style="background:${CAT_BG[e.category]};color:${CAT_TXT[e.category]}">
          ${e.category}
        </span>
      </span>
      <span class="exp-amount">${fmt(e.amount)}</span>
      <span class="exp-date">${e.date}</span>
      <button class="del-btn" onclick="deleteExpense('${e.id}')" title="Delete">✕</button>
    </div>
  `).join('');
}

/* ---------- Charts ---------- */

/** Render the donut (by category) and line (daily trend) charts */
function renderCharts(exps) {
  /* -- Category donut -- */
  const catTotals = {};
  exps.forEach(e => {
    catTotals[e.category] = (catTotals[e.category] || 0) + e.amount;
  });

  const cats      = Object.keys(catTotals);
  const catVals   = cats.map(c => Math.round(catTotals[c]));
  const catColors = cats.map(c => CAT_COLORS[c] || '#888');

  if (pieInst) pieInst.destroy();
  pieInst = new Chart(document.getElementById('pieChart'), {
    type: 'doughnut',
    data: {
      labels:   cats,
      datasets: [{
        data:            catVals,
        backgroundColor: catColors,
        borderWidth:     0,
        hoverOffset:     4
      }]
    },
    options: {
      responsive:          true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } }
    }
  });

  /* Rebuild legend */
  document.getElementById('pieLegend').innerHTML = cats.map((c, i) => `
    <span class="leg">
      <span class="leg-dot" style="background:${catColors[i]}"></span>${c}
    </span>
  `).join('');

  /* -- Daily trend line -- */
  const dayMap = {};
  exps.forEach(e => {
    dayMap[e.date] = (dayMap[e.date] || 0) + e.amount;
  });
  const days = Object.keys(dayMap).sort();

  if (lineInst) lineInst.destroy();
  lineInst = new Chart(document.getElementById('lineChart'), {
    type: 'line',
    data: {
      labels:   days.map(d => d.slice(5)),
      datasets: [{
        label:           'Spent',
        data:            days.map(d => Math.round(dayMap[d])),
        borderColor:     '#378ADD',
        backgroundColor: 'rgba(55,138,221,0.08)',
        tension:         0.3,
        pointRadius:     4,
        pointBackgroundColor: '#378ADD',
        fill:            true
      }]
    },
    options: {
      responsive:          true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { ticks: { font: { size: 11 } } },
        y: {
          ticks: {
            font: { size: 11 },
            callback: v => '₹' + v.toLocaleString('en-IN')
          }
        }
      }
    }
  });
}

/* ---------- API Actions ---------- */

/** POST a new expense to the Flask API */
async function addExpense() {
  const name     = document.getElementById('expName').value.trim();
  const amount   = parseFloat(document.getElementById('expAmt').value);
  const category = document.getElementById('expCat').value;
  const date     = document.getElementById('expDate').value;

  if (!name || !amount || !date) {
    toast('Please fill in all fields.');
    return;
  }

  const res    = await fetch('/api/expenses', {
    method:  'POST',
    headers: { 'Content-Type': 'application/json' },
    body:    JSON.stringify({ name, amount, category, date })
  });
  const newExp = await res.json();

  allExpenses.push(newExp);
  document.getElementById('expName').value = '';
  document.getElementById('expAmt').value  = '';
  render();
  toast('Expense added!');
}

/** DELETE an expense by ID */
async function deleteExpense(id) {
  await fetch(`/api/expenses/${id}`, { method: 'DELETE' });
  allExpenses = allExpenses.filter(e => e.id !== id);
  render();
  toast('Expense deleted.');
}

/** POST the monthly budget amount */
async function saveBudget() {
  const m      = selectedMonth();
  const budget = parseFloat(document.getElementById('budgetInput').value) || 0;

  await fetch('/api/budgets', {
    method:  'POST',
    headers: { 'Content-Type': 'application/json' },
    body:    JSON.stringify({ month: m, budget })
  });

  budgets[m] = budget;
  render();
  toast('Budget saved!');
}

/** Trigger CSV download for the selected month */
function exportCSV() {
  window.location.href = `/api/export/${selectedMonth()}`;
}

/* ---------- Initialise ---------- */
initMonthSel();
document.getElementById('expDate').value = new Date().toISOString().split('T')[0];
loadData();
