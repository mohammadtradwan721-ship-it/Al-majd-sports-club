// =========================================================================
// Al Majd Sports Club - Subscription Management Logic
// =========================================================================

let currentUser = null;
let allPlayers = [];
let currentFilter = 'all';

// DOM Elements
const authView = document.getElementById('auth-view');
const dashboardView = document.getElementById('dashboard-view');
const authForm = document.getElementById('auth-form');
const authSubmitBtn = document.getElementById('auth-submit-btn');
const authError = document.getElementById('auth-error');

const addPlayerForm = document.getElementById('add-player-form');
const registerDateInput = document.getElementById('register-date');
const searchInput = document.getElementById('search-input');
const clearSearchBtn = document.getElementById('clear-search-btn');
const quickSearchResult = document.getElementById('quick-search-result');
const playersTbody = document.getElementById('players-tbody');
const emptyState = document.getElementById('empty-state');

// Initialize Icons & Default Date
document.addEventListener('DOMContentLoaded', () => {
    lucide.createIcons();
    registerDateInput.value = getTodayISO();
    document.getElementById('today-date-display').textContent = `اليوم: ${formatArabicDate(getTodayISO())}`;
    checkSession();
});

// ==================== DATE HELPERS ====================
function getTodayISO() {
    const now = new Date();
    const offset = now.getTimezoneOffset();
    const local = new Date(now.getTime() - (offset * 60 * 1000));
    return local.toISOString().split('T')[0];
}

// Add 1 calendar month safely (handles Jan 31 -> Feb 28/29)
function addOneMonth(dateStr) {
    const [year, month, day] = dateStr.split('-').map(Number);
    const targetMonth = month;
    const d = new Date(year, targetMonth, day);
    if (d.getMonth() !== targetMonth % 12) {
        return new Date(year, targetMonth + 1, 0).toISOString().split('T')[0];
    }
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const da = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${da}`;
}

function getDaysDifference(targetDateStr) {
    const todayStr = getTodayISO();
    const today = new Date(todayStr + 'T00:00:00');
    const target = new Date(targetDateStr + 'T00:00:00');
    const diffTime = target - today;
    return Math.round(diffTime / (1000 * 60 * 60 * 24));
}

function formatArabicDate(dateStr) {
    if (!dateStr) return '-';
    const [y, m, d] = dateStr.split('-');
    return `${d}/${m}/${y}`;
}

// ==================== USERNAME -> VIRTUAL EMAIL CONVERTER ====================
// يحول أي اسم عربي أو إنجليزي إلى معرّف فريد صالح لـ Supabase Auth بدون إيميل حقيقي
function usernameToVirtualEmail(rawName) {
    const normalized = rawName.trim().toLowerCase().replace(/\s+/g, ' ');
    const hexId = Array.from(new TextEncoder().encode(normalized))
        .map(b => b.toString(16).padStart(2, '0'))
        .join('');
    return `coach_${hexId}@almajd.local`;
}

// ==================== ONE-STEP AUTHENTICATION ====================
authForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    authError.style.display = 'none';

    if (SUPABASE_URL === "YOUR_SUPABASE_PROJECT_URL") {
        authError.textContent = "يرجى وضع رابط ومفتاح Supabase في ملف config.js أولاً.";
        authError.style.display = 'block';
        return;
    }

    const displayName = document.getElementById('coach-username').value.trim();
    const password = document.getElementById('coach-password').value;

    if (!displayName) return;

    const virtualEmail = usernameToVirtualEmail(displayName);
    authSubmitBtn.disabled = true;
    authSubmitBtn.querySelector('span').textContent = 'جاري الدخول...';

    try {
        // 1. محاولة تسجيل الدخول مباشرة إذا كان الاسم مسجلاً مسبقاً
        const { data: signInData, error: signInError } = await supabaseClient.auth.signInWithPassword({
            email: virtualEmail,
            password: password
        });

        if (!signInError && signInData?.user) {
            currentUser = signInData.user;
            showDashboard();
            return;
        }

        // 2. إذا لم يكن الحساب موجوداً، يتم إنشاؤه تلقائياً بنفس الاسم وكلمة السر
        const { data: signUpData, error: signUpError } = await supabaseClient.auth.signUp({
            email: virtualEmail,
            password: password,
            options: {
                data: { coach_name: displayName }
            }
        });

        if (signUpError) {
            // إذا كان الاسم محجوزاً مسبقاً وكلمة السر المدخلة خاطئة
            if (signUpError.message.includes('User already registered')) {
                throw new Error('WRONG_PASSWORD_FOR_EXISTING_NAME');
            }
            throw signUpError;
        }

        if (signUpData?.session) {
            currentUser = signUpData.user;
            showToast(`أهلاً بك ${displayName}! تم إنشاء صفحتك الخاصة بنجاح.`);
            showDashboard();
        } else {
            authError.textContent = "يرجى إيقاف خيار 'Confirm email' من إعدادات Authentication في Supabase لتفعيل الدخول الفوري.";
            authError.style.display = 'block';
        }

    } catch (err) {
        authError.textContent = translateAuthError(err.message);
        authError.style.display = 'block';
    } finally {
        authSubmitBtn.disabled = false;
        authSubmitBtn.querySelector('span').textContent = 'دخول إلى صفحتي الخاصة';
    }
});

function translateAuthError(msg) {
    if (msg === 'WRONG_PASSWORD_FOR_EXISTING_NAME' || msg.includes('Invalid login credentials')) {
        return 'هذا الاسم مستخدم مسبقاً، وكلمة السر المدخلة غير صحيحة. أدخل كلمة السر الصحيحة لهذا الاسم أو اختر اسماً مختلفاً.';
    }
    if (msg.includes('Password should be at least')) {
        return 'كلمة السر يجب أن تتكون من 6 أحرف أو أرقام على الأقل.';
    }
    return `حدث خطأ: ${msg}`;
}

async function checkSession() {
    if (SUPABASE_URL === "YOUR_SUPABASE_PROJECT_URL") return;
    const { data: { session } } = await supabaseClient.auth.getSession();
    if (session) {
        currentUser = session.user;
        showDashboard();
    }
}

document.getElementById('logout-btn').addEventListener('click', async () => {
    await supabaseClient.auth.signOut();
    currentUser = null;
    allPlayers = [];
    dashboardView.style.display = 'none';
    authView.style.display = 'flex';
});

function showDashboard() {
    authView.style.display = 'none';
    dashboardView.style.display = 'block';

    const coachName = currentUser?.user_metadata?.coach_name || "الكوتش";
    document.getElementById('coach-name-display').textContent = `صفحة المدرب: ${coachName}`;

    fetchPlayers();
}

// ==================== DATABASE CRUD OPERATIONS ====================
async function fetchPlayers() {
    const { data, error } = await supabaseClient
        .from('players')
        .select('*')
        .order('next_due_date', { ascending: true });

    if (error) {
        showToast('خطأ في جلب البيانات: ' + error.message);
        return;
    }

    allPlayers = data || [];
    renderDashboard();
}

addPlayerForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('player-name').value.trim();
    const startDate = registerDateInput.value;
    const notes = document.getElementById('player-notes').value.trim();

    if (!name || !startDate) return;

    const nextDueDate = addOneMonth(startDate);
    const todayISO = getTodayISO();

    const newPlayer = {
        coach_id: currentUser.id,
        full_name: name,
        registration_date: startDate,
        next_due_date: nextDueDate,
        is_paid: true,
        last_paid_date: startDate === todayISO ? todayISO : null,
        notes: notes
    };

    const { error } = await supabaseClient.from('players').insert([newPlayer]);

    if (error) {
        showToast('تعذر إضافة اللاعب: ' + error.message);
        return;
    }

    document.getElementById('player-name').value = '';
    document.getElementById('player-notes').value = '';
    registerDateInput.value = getTodayISO();
    showToast(`تم تسجيل اللاعب "${name}" بنجاح!`);
    fetchPlayers();
});

async function renewPlayerSubscription(playerId, playerName, currentDueDate) {
    const todayISO = getTodayISO();
    const baseDate = getDaysDifference(currentDueDate) < 0 ? todayISO : currentDueDate;
    const newDueDate = addOneMonth(baseDate);

    const { error } = await supabaseClient
        .from('players')
        .update({
            next_due_date: newDueDate,
            is_paid: true,
            last_paid_date: todayISO
        })
        .eq('id', playerId);

    if (error) {
        showToast('خطأ أثناء التجديد: ' + error.message);
        return;
    }

    showToast(`تم تجديد اشتراك "${playerName}" لشهر جديد!`);
    fetchPlayers();
}

async function togglePaidStatus(playerId, currentStatus) {
    const todayISO = getTodayISO();
    const nextStatus = !currentStatus;

    const { error } = await supabaseClient
        .from('players')
        .update({
            is_paid: nextStatus,
            last_paid_date: nextStatus ? todayISO : null
        })
        .eq('id', playerId);

    if (error) {
        showToast('خطأ في تحديث الحالة');
        return;
    }

    showToast(nextStatus ? 'تم تحديد الحالة: مدفوع ✓' : 'تم تحديد الحالة: غير مدفوع');
    fetchPlayers();
}

async function deletePlayer(playerId, playerName) {
    if (!confirm(`هل أنت متأكد من حذف اللاعب "${playerName}" نهائياً؟`)) return;

    const { error } = await supabaseClient
        .from('players')
        .delete()
        .eq('id', playerId);

    if (error) {
        showToast('تعذر حذف اللاعب');
        return;
    }

    showToast(`تم حذف اللاعب "${playerName}".`);
    fetchPlayers();
}

// ==================== RENDERING & ANALYTICS ====================
function renderDashboard() {
    updateTopKPIs();
    renderPlayersTable();
    handleQuickSearch();
}

function updateTopKPIs() {
    const todayISO = getTodayISO();
    const total = allPlayers.length;

    const dueTodayOrOverdue = allPlayers.filter(p => getDaysDifference(p.next_due_date) <= 0).length;
    const paidToday = allPlayers.filter(p => p.last_paid_date === todayISO && p.is_paid).length;
    const upcomingSoon = allPlayers.filter(p => {
        const diff = getDaysDifference(p.next_due_date);
        return diff > 0 && diff <= 5;
    }).length;

    document.getElementById('stat-total-players').textContent = total;
    document.getElementById('stat-due-today').textContent = dueTodayOrOverdue;
    document.getElementById('stat-paid-today').textContent = paidToday;
    document.getElementById('stat-upcoming').textContent = upcomingSoon;
}

function renderPlayersTable() {
    const query = searchInput.value.trim().toLowerCase();
    const sorted = [...allPlayers].sort((a, b) => new Date(a.next_due_date) - new Date(b.next_due_date));

    const filtered = sorted.filter(player => {
        const matchesName = player.full_name.toLowerCase().includes(query);
        if (!matchesName) return false;

        const diff = getDaysDifference(player.next_due_date);
        if (currentFilter === 'due') return diff <= 0 || !player.is_paid;
        if (currentFilter === 'soon') return diff > 0 && diff <= 5;
        if (currentFilter === 'active') return diff > 0 && player.is_paid;
        return true;
    });

    playersTbody.innerHTML = '';

    if (filtered.length === 0) {
        emptyState.style.display = 'block';
        return;
    }

    emptyState.style.display = 'none';

    filtered.forEach((player, idx) => {
        const diff = getDaysDifference(player.next_due_date);
        const daysBadge = getDaysBadgeHTML(diff);
        const paidBadge = getPaidBadgeHTML(player.is_paid, diff);

        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>${idx + 1}</td>
            <td>
                <span class="player-name-cell">${escapeHTML(player.full_name)}</span>
                ${player.notes ? `<span class="player-note-sub">${escapeHTML(player.notes)}</span>` : ''}
            </td>
            <td>${formatArabicDate(player.registration_date)}</td>
            <td><strong>${formatArabicDate(player.next_due_date)}</strong></td>
            <td>${daysBadge}</td>
            <td>${paidBadge}</td>
            <td>
                <div class="action-group">
                    <button class="btn-renew" onclick="renewPlayerSubscription('${player.id}', '${escapeQuotes(player.full_name)}', '${player.next_due_date}')" title="تجديد الاشتراك لشهر إضافي">
                        <i data-lucide="refresh-cw" style="width:14px;height:14px;"></i>
                        <span>تجديد شهر</span>
                    </button>
                    <button class="btn-toggle-status" onclick="togglePaidStatus('${player.id}', ${player.is_paid})" title="تبديل حالة الدفع">
                        ${player.is_paid ? 'تعيين كـ غير مدفوع' : 'تعيين كـ مدفوع'}
                    </button>
                    <button class="btn-delete" onclick="deletePlayer('${player.id}', '${escapeQuotes(player.full_name)}')" title="حذف اللاعب">
                        <i data-lucide="trash-2" style="width:15px;height:15px;"></i>
                    </button>
                </div>
            </td>
        `;
        playersTbody.appendChild(tr);
    });

    lucide.createIcons();
}

function getDaysBadgeHTML(diff) {
    if (diff < 0) {
        return `<span class="badge badge-overdue">متأخر بـ ${Math.abs(diff)} يوم</span>`;
    }
    if (diff === 0) {
        return `<span class="badge badge-today">الدفع اليوم!</span>`;
    }
    if (diff <= 5) {
        return `<span class="badge badge-soon">باقي ${diff} أيام</span>`;
    }
    return `<span class="badge badge-paid">باقي ${diff} يوم</span>`;
}

function getPaidBadgeHTML(isPaid, diff) {
    if (!isPaid || diff <= 0) {
        return `<span class="badge badge-unpaid">بانتظار الدفع</span>`;
    }
    return `<span class="badge badge-paid">مدفوع ✓</span>`;
}

// ==================== SEARCH & FILTERS ====================
searchInput.addEventListener('input', () => {
    clearSearchBtn.style.display = searchInput.value ? 'block' : 'none';
    renderPlayersTable();
    handleQuickSearch();
});

clearSearchBtn.addEventListener('click', () => {
    searchInput.value = '';
    clearSearchBtn.style.display = 'none';
    quickSearchResult.style.display = 'none';
    renderPlayersTable();
});

function handleQuickSearch() {
    const query = searchInput.value.trim().toLowerCase();
    if (!query) {
        quickSearchResult.style.display = 'none';
        return;
    }

    const match = allPlayers.find(p => p.full_name.toLowerCase().includes(query));
    if (!match) {
        quickSearchResult.style.display = 'block';
        quickSearchResult.innerHTML = `لا يوجد لاعب مطابق للاسم "<strong>${escapeHTML(searchInput.value)}</strong>".`;
        return;
    }

    const diff = getDaysDifference(match.next_due_date);
    let statusText = '';
    if (diff < 0) statusText = `متأخر عن الدفع منذ ${Math.abs(diff)} يوم`;
    else if (diff === 0) statusText = `موعد دفعه اليوم!`;
    else statusText = `باقي له ${diff} يوم حتى موعد الدفع القادم`;

    quickSearchResult.style.display = 'block';
    quickSearchResult.innerHTML = `
        <strong>${escapeHTML(match.full_name)}</strong>: سجل بتاريخ <strong>${formatArabicDate(match.registration_date)}</strong> — ${statusText} (${formatArabicDate(match.next_due_date)}).
    `;
}

document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentFilter = btn.dataset.filter;
        renderPlayersTable();
    });
});

// ==================== UTILITIES ====================
function showToast(message) {
    const toast = document.getElementById('toast');
    toast.textContent = message;
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), 3200);
}

function escapeHTML(str) {
    return str.replace(/[&<>"']/g, m => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
}

function escapeQuotes(str) {
    return str.replace(/'/g, "\'").replace(/"/g, '&quot;');
}
