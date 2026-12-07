/* ==========================================================
   PocketLedger | script.js
   Vanilla JavaScript, no libraries. What it does:
     1. Starts with sample transactions when nothing is saved
     2. Saves and loads transactions with localStorage
     3. Adds new transactions from the form (with validation)
     4. Shows the filtered list and updates the three totals
     5. Deletes single transactions
     6. Resets everything back to the sample data
   ========================================================== */
'use strict';

const STORAGE_KEY = 'pocketledger.transactions';
const INCOME_CATEGORIES = ['Salary', 'Freelance', 'Gift', 'Other']; // matches the form's income options

/* ---------- Page elements ---------- */
const form = document.getElementById('transaction-form');
const formError = document.getElementById('form-error');
const list = document.getElementById('transaction-list');
const emptyState = document.getElementById('empty-state');
const filterButtons = document.querySelectorAll('[data-filter]');
const resetButton = document.getElementById('reset-btn');
const balanceEl = document.getElementById('balance-amount');
const incomeEl = document.getElementById('income-amount');
const expenseEl = document.getElementById('expense-amount');

/* ---------- App state ---------- */
let transactions = [];
let activeFilter = 'all'; // 'all' | 'income' | 'expense'

/* ---------- Formatting helpers ---------- */
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const pad = (n) => String(n).padStart(2, '0');

// Date as "YYYY-MM-DD" in the user's own time zone
function toISODate(date) {
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
}

// "2026-12-04" becomes "Dec 4" (the year is added only for other years)
function formatDate(iso) {
  const [year, month, day] = iso.split('-').map(Number);
  const options = { month: 'short', day: 'numeric' };
  if (year !== new Date().getFullYear()) options.year = 'numeric';
  return new Intl.DateTimeFormat('en-US', options).format(new Date(year, month - 1, day));
}

const createId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/* ---------- 1. Sample data ---------- */
// Dates are relative to today, so the sample always looks recent
function getSampleTransactions() {
  const DAY = 24 * 60 * 60 * 1000;
  const base = Date.now();
  let order = 0; // keeps same-day items in a steady order

  const make = (title, amount, type, category, daysAgo) => {
    const when = new Date(base - daysAgo * DAY);
    return { id: createId(), title, amount, type, category, date: toISODate(when), createdAt: base - daysAgo * DAY + order++ };
  };

  return [
    make('Monthly salary', 3200, 'income', 'Salary', 4),
    make('Rent', 1150, 'expense', 'Housing', 4),
    make('Groceries', 86.4, 'expense', 'Food', 2),
    make('Electric bill', 62.15, 'expense', 'Utilities', 1)
  ];
}

/* ---------- 2. Saving and loading ---------- */
function isValidTransaction(tx) {
  return Boolean(tx) &&
    typeof tx.id === 'string' &&
    typeof tx.title === 'string' &&
    Number.isFinite(tx.amount) && tx.amount > 0 &&
    (tx.type === 'income' || tx.type === 'expense') &&
    typeof tx.category === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(tx.date);
}

// Returns the saved list, or null if nothing usable is saved yet
function loadTransactions() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === null) return null;
    const parsed = JSON.parse(saved);
    return Array.isArray(parsed) ? parsed.filter(isValidTransaction) : null;
  } catch (error) {
    return null; // storage blocked or the saved text was damaged
  }
}

function saveTransactions() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(transactions));
  } catch (error) {
    // Storage can be full or blocked (e.g. private mode). The app keeps working until the page closes.
  }
}

/* ---------- 4. Rendering ---------- */
// Small helper to build an element with a class and text
function el(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text; // textContent keeps user text from being read as HTML
  return node;
}

function createRow(tx) {
  const row = el('li', 'txn txn--' + tx.type);
  row.dataset.id = tx.id;
  row.dataset.type = tx.type;

  const main = el('div', 'txn-main');
  main.append(
    el('p', 'txn-title', tx.title),
    el('p', 'txn-meta', tx.category + ', ' + formatDate(tx.date))
  );

  const sign = tx.type === 'income' ? '+' : '-';
  const remove = el('button', 'txn-delete', '\u00d7'); // the multiplication sign looks like an X
  remove.type = 'button';
  remove.setAttribute('aria-label', 'Delete ' + tx.title);

  const side = el('div', 'txn-side');
  side.append(el('p', 'txn-amount', sign + currency.format(tx.amount)), remove);

  row.append(main, side);
  return row;
}

// Newest first. The three totals always use every transaction, whatever the filter.
function renderSummary() {
  let incomeCents = 0;
  let expenseCents = 0;

  transactions.forEach((tx) => {
    const cents = Math.round(tx.amount * 100); // whole cents avoid floating-point drift
    if (tx.type === 'income') incomeCents += cents;
    else expenseCents += cents;
  });

  const balanceCents = incomeCents - expenseCents;
  incomeEl.textContent = currency.format(incomeCents / 100);
  expenseEl.textContent = currency.format(expenseCents / 100);
  balanceEl.textContent = currency.format(balanceCents / 100);
  balanceEl.classList.toggle('amount--negative', balanceCents < 0);
}

function renderList() {
  const visible = transactions
    .filter((tx) => activeFilter === 'all' || tx.type === activeFilter)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);

  list.replaceChildren(...visible.map(createRow));
  emptyState.hidden = visible.length > 0;

  filterButtons.forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.filter === activeFilter));
  });
}

function render() {
  renderSummary();
  renderList();
}

// Every change goes through here: save, then redraw
function update() {
  saveTransactions();
  render();
}

/* ---------- 3. Adding a transaction ---------- */
function showError(message, field) {
  formError.textContent = message;
  formError.hidden = false;
  form.querySelectorAll('[aria-invalid]').forEach((input) => input.removeAttribute('aria-invalid'));
  field.setAttribute('aria-invalid', 'true');
  field.focus();
}

function clearError() {
  formError.hidden = true;
  formError.textContent = '';
  form.querySelectorAll('[aria-invalid]').forEach((input) => input.removeAttribute('aria-invalid'));
}

const categoryKind = (category) => (INCOME_CATEGORIES.includes(category) ? 'income' : 'expense');

form.addEventListener('submit', (event) => {
  event.preventDefault(); // stop the page from reloading

  const title = form.elements.title.value.trim();
  const amount = Number(form.elements.amount.value);
  const type = form.elements.type.value;
  const category = form.elements.category.value;

  // Validation: a title, an amount above zero, and a category that fits the type
  if (!title) return showError('Please enter a title.', form.elements.title);
  if (!Number.isFinite(amount) || amount <= 0) {
    return showError('Enter an amount greater than zero.', form.elements.amount);
  }
  if (categoryKind(category) !== type) {
    return showError('Choose an ' + (type === 'income' ? 'income' : 'expense') + ' category.', form.elements.category);
  }

  transactions.push({
    id: createId(),
    title,
    amount: Math.round(amount * 100) / 100, // keep two decimal places
    type,
    category,
    date: toISODate(new Date()),
    createdAt: Date.now()
  });

  // Make sure the new item is visible
  if (activeFilter !== 'all' && activeFilter !== type) activeFilter = 'all';

  update();
  clearError();
  form.reset();
  form.elements.title.focus();
});

// Typing again clears the error message
form.addEventListener('input', clearError);

// When the type changes, switch to a matching category
form.elements.type.addEventListener('change', () => {
  const { type, category } = form.elements;
  if (categoryKind(category.value) !== type.value) {
    category.value = type.value === 'income' ? 'Salary' : 'Food';
  }
});

/* ---------- Filter buttons ---------- */
filterButtons.forEach((button) => {
  button.addEventListener('click', () => {
    activeFilter = button.dataset.filter;
    renderList();
  });
});

/* ---------- 5. Deleting a transaction ---------- */
list.addEventListener('click', (event) => {
  const button = event.target.closest('.txn-delete');
  if (!button) return;

  const id = button.closest('.txn').dataset.id;
  transactions = transactions.filter((tx) => tx.id !== id);
  update();
});

/* ---------- 6. Reset to sample data ---------- */
resetButton.addEventListener('click', () => {
  if (!window.confirm('Replace all transactions with the sample data?')) return;

  transactions = getSampleTransactions();
  activeFilter = 'all';
  clearError();
  form.reset();
  update();
});

/* ---------- Start ---------- */
transactions = loadTransactions();
if (transactions === null) {
  transactions = getSampleTransactions(); // first visit: use the sample data
  saveTransactions();
}
render();
