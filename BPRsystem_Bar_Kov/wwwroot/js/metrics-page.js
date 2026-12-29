// ===== DOM =====
const selectMetrics = document.getElementById('diagram-select-metrics');
const chartBlock = document.getElementById('chart-block');
const noDataMsg = document.getElementById('no-data-msg');
const canvas = document.getElementById('metrics-chart');
const kpiCards = document.getElementById('kpi-cards');

const fromSelect = document.getElementById('from-select');
const toSelect = document.getElementById('to-select');
const compareBtn = document.getElementById('compare-btn');
const compareResult = document.getElementById('compare-result');
const compareTbody = document.getElementById('compare-tbody');

// ===== Выбор процесса (собственный выпадающий список) =====
const familySelectBtn = document.getElementById('family-select-btn');
const familySelectLabel = document.getElementById('family-select-label');
const familySelectMenu = document.getElementById('family-select-menu');
const familySelectList = document.getElementById('family-select-list');
const familySearch = document.getElementById('family-search');

// Превью выбранных версий в карточках As-Is / To-Be
const fromDuration = document.getElementById('from-duration');
const fromMeta = document.getElementById('from-meta');
const toDuration = document.getElementById('to-duration');
const toMeta = document.getElementById('to-meta');

const bottleneckBlock = document.getElementById('bottleneck-block');
const bottleneckName = document.getElementById('bottleneck-name');
const bottleneckDuration = document.getElementById('bottleneck-duration');

// ===== Меню "Открыть схему" / "Открыть версию" =====
const openMenuBtn = document.getElementById('metrics-open-menu-btn');
const openMenu = document.getElementById('metrics-open-menu');
const openList = document.getElementById('metrics-open-list');
const openSearch = document.getElementById('metrics-open-search');

const versionsMenuBtn = document.getElementById('metrics-versions-menu-btn');
const versionsMenu = document.getElementById('metrics-versions-menu');
const versionsList = document.getElementById('metrics-versions-list');
const versionsSearch = document.getElementById('metrics-versions-search');

// ===== Название и версия выбранной схемы =====
const currentDiagramInfo = document.getElementById('current-diagram-info');
const currentDiagramName = document.getElementById('current-diagram-name');
const currentDiagramVersion = document.getElementById('current-diagram-version');



// ===== Кэш семей и график =====
let familiesCache = []; // сюда сохраняются сгруппированные данные
let selectedFamilyRootId = ''; // выбранный rootId процесса
let chartInstance = null;

// ===== Утилиты меню =====
// Закрыть все выпадающие меню
function closeAllMenus() {
    if (openMenu) openMenu.hidden = true;
    if (openMenuBtn) openMenuBtn.setAttribute('aria-expanded', 'false');
    if (versionsMenu) versionsMenu.hidden = true;
    if (versionsMenuBtn) versionsMenuBtn.setAttribute('aria-expanded', 'false');
    if (familySelectMenu) familySelectMenu.hidden = true;
    if (familySelectBtn) familySelectBtn.setAttribute('aria-expanded', 'false');
}

// Фильтрация пунктов по data-search
function applySearchFilter(container, query) {
    if (!container) return;
    const q = (query || '').trim().toLowerCase();
    const items = container.querySelectorAll('[data-search]');
    let visible = 0;
    items.forEach(item => {
        const match = !q || (item.dataset.search || '').includes(q);
        item.hidden = !match;
        if (match) visible++;
    });
    const empty = container.querySelector('.dropdown-empty-search');
    if (empty) empty.hidden = visible > 0;
}

//Форматирование данных (Узкие места)
function formatDuration(min) {
    if (min == null || isNaN(min)) return '—';
    return min >= 1440 ? `${(min / 1440).toFixed(1)} дн.` : `${Math.round(min)} мин.`;
}

// ===== Загрузка списка схем в меню "Открыть схему" =====
async function loadOpenMenuList() {
    if (!openList) return;
    openList.innerHTML = '<p class="dropdown-empty">Загрузка списка…</p>';

    try {
        const res = await fetch('/api/process/list');
        if (!res.ok) throw new Error('Ошибка загрузки списка');
        const list = await res.json();

        if (!list || !list.length) {
            openList.innerHTML = '<p class="dropdown-empty">Нет сохранённых схем</p>';
            return;
        }

        openList.innerHTML = '';
        const currentId = selectMetrics ? selectMetrics.value : '';

        list.forEach(item => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'dropdown-diagram-item' +
                (String(item.id) === String(currentId) ? ' is-active' : '');

            const name = document.createElement('span');
            name.className = 'dropdown-diagram-name';
            name.textContent = item.name;

            const meta = document.createElement('span');
            meta.className = 'dropdown-diagram-meta';
            const date = item.createdAt ? new Date(item.createdAt).toLocaleString() : '';
            meta.textContent = `V${item.version}${date ? ' • ' + date : ''}`;

            btn.appendChild(name);
            btn.appendChild(meta);

            // строка для поиска
            btn.dataset.search = `${item.name} V${item.version} ${date}`.toLowerCase();

            btn.addEventListener('click', () => {
                if (selectMetrics) {
                    selectMetrics.value = item.id;
                    selectMetrics.dispatchEvent(new Event('change', { bubbles: true }));
                }
                closeAllMenus();
            });

            openList.appendChild(btn);
        });

        const noMatches = document.createElement('p');
        noMatches.className = 'dropdown-empty dropdown-empty-search';
        noMatches.textContent = 'Ничего не найдено';
        noMatches.hidden = true;
        openList.appendChild(noMatches);

        if (openSearch) {
            openSearch.value = '';
            openSearch.oninput = () => applySearchFilter(openList, openSearch.value);
            applySearchFilter(openList, '');
        }
    } catch (err) {
        console.error('Ошибка получения списка схем:', err);
        openList.innerHTML = '<p class="dropdown-empty">Не удалось загрузить список</p>';
    }
}

// ===== Загрузка списка версий в меню "Открыть версию" =====
async function loadVersionsMenuList() {
    if (!versionsList) return;

    const id = selectMetrics ? selectMetrics.value : '';
    if (!id) {
        versionsList.innerHTML = '<p class="dropdown-empty">Сначала выберите схему</p>';
        return;
    }

    versionsList.innerHTML = '<p class="dropdown-empty">Загрузка версий…</p>';

    try {
        const res = await fetch(`/api/process/${id}/versions`);
        if (!res.ok) throw new Error('Ошибка загрузки версий');
        const versions = await res.json();

        if (!versions || !versions.length) {
            versionsList.innerHTML = '<p class="dropdown-empty">Версий нет</p>';
            return;
        }

        versionsList.innerHTML = '';

        versions.forEach(v => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'dropdown-diagram-item' +
                (String(v.id) === String(id) ? ' is-active' : '');

            const name = document.createElement('span');
            name.className = 'dropdown-diagram-name';
            name.textContent = v.label || `Версия ${v.version}`;

            const meta = document.createElement('span');
            meta.className = 'dropdown-diagram-meta';
            const date = v.createdAt ? new Date(v.createdAt).toLocaleString() : '';
            meta.textContent = `V${v.version}${v.isAutoSave ? ' • авто' : ''}${date ? ' • ' + date : ''}`;

            btn.appendChild(name);
            btn.appendChild(meta);

            btn.dataset.search = `${v.label || ''} V${v.version} ${date}`.toLowerCase();

            btn.addEventListener('click', () => {
                // id версии = id процесса для /metrics
                if (selectMetrics) {
                    selectMetrics.value = v.id;
                    selectMetrics.dispatchEvent(new Event('change', { bubbles: true }));
                }
                closeAllMenus();
            });

            versionsList.appendChild(btn);
        });

        const noMatches = document.createElement('p');
        noMatches.className = 'dropdown-empty dropdown-empty-search';
        noMatches.textContent = 'Ничего не найдено';
        noMatches.hidden = true;
        versionsList.appendChild(noMatches);

        if (versionsSearch) {
            versionsSearch.value = '';
            versionsSearch.oninput = () => applySearchFilter(versionsList, versionsSearch.value);
            applySearchFilter(versionsList, '');
        }
    } catch (err) {
        console.error('Ошибка загрузки версий:', err);
        versionsList.innerHTML = '<p class="dropdown-empty">Не удалось загрузить версии</p>';
    }
}

// ===== Утилита форматирования дельты (возвращает раскрашенное значение дельты со стрелкой ▼/▲) =====
function formatDelta(percent) {
    if (percent === 0) return '<span class="text-muted">0%</span>';
    const isNegative = percent < 0;
    const color = isNegative ? 'green' : 'red';
    const arrow = isNegative ? '▼' : '▲';
    return `<span style="color:${color}; font-weight:bold;">${arrow} ${Math.abs(percent)}%</span>`;
}

// ===== Загрузка семей и списков =====
async function loadFamiliesAndLists() {
    const res = await fetch('/api/process/list-all');
    familiesCache = await res.json();

    // Основной селект метрик — заполнение всеми версиями (плоский список)
    selectMetrics.innerHTML = '<option value="">-- Выберите схему --</option>';
    familiesCache.forEach(family => {
        family.versions.forEach(v => {
            const opt = document.createElement('option');
            opt.value = v.id;
            opt.textContent = `${family.name} V${v.version}`;
            selectMetrics.appendChild(opt);
        });
    });

    // Список процессов для сравнения
    renderFamilyList();
}

// ===== Отрисовка списка процессов =====
function renderFamilyList() {
    if (!familySelectList) return;

    familySelectList.innerHTML = '';

    if (!familiesCache.length) {
        familySelectList.innerHTML = '<p class="dropdown-empty">Нет процессов</p>';
        return;
    }

    familiesCache.forEach(family => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'dropdown-diagram-item' +
            (String(family.rootId) === String(selectedFamilyRootId) ? ' is-active' : '');

        const name = document.createElement('span');
        name.className = 'dropdown-diagram-name';
        name.textContent = family.name;

        const meta = document.createElement('span');
        meta.className = 'dropdown-diagram-meta';
        meta.textContent = `Версий: ${family.versions ? family.versions.length : 0}`;

        btn.appendChild(name);
        btn.appendChild(meta);

        btn.dataset.search = String(family.name || '').toLowerCase();

        btn.addEventListener('click', () => {
            selectedFamilyRootId = family.rootId;
            if (familySelectLabel) familySelectLabel.textContent = family.name;
            closeAllMenus();
            fillVersionSelects(family);
            compareResult.style.display = 'none';
            renderFamilyList();
            if (familySearch) {
                familySearch.value = '';
                applySearchFilter(familySelectList, '');
            }
        });

        familySelectList.appendChild(btn);
    });

    const noMatches = document.createElement('p');
    noMatches.className = 'dropdown-empty dropdown-empty-search';
    noMatches.textContent = 'Ничего не найдено';
    noMatches.hidden = true;
    familySelectList.appendChild(noMatches);
}

// ===== Заполнение селектов версий при выборе семьи =====
function fillVersionSelects(family) {
    fromSelect.innerHTML = '<option value="">-- As-Is (было) --</option>';
    toSelect.innerHTML = '<option value="">-- To-Be (стало) --</option>';

    if (!family) {
        loadVersionMetricsPreview('', 'from-duration', 'from-meta');
        loadVersionMetricsPreview('', 'to-duration', 'to-meta');
        return;
    }

    family.versions.forEach(v => {
        const label = `V${v.version} — ${v.name}`;

        const opt1 = document.createElement('option');
        opt1.value = v.id;
        opt1.textContent = label;
        fromSelect.appendChild(opt1);

        const opt2 = opt1.cloneNode(true);
        toSelect.appendChild(opt2);
    });

    // Автовыбор: As-Is = самая старая, To-Be = самая новая
    if (family.versions.length >= 2) {
        fromSelect.value = family.versions[family.versions.length - 1].id;
        toSelect.value = family.versions[0].id;
    }

    loadVersionMetricsPreview(fromSelect.value, 'from-duration', 'from-meta');
    loadVersionMetricsPreview(toSelect.value, 'to-duration', 'to-meta');
    updateCompareHeaders();
}

// ===== Загрузка последнего снимка метрик для превью версии =====
async function loadVersionMetricsPreview(versionId, durationId, metaId) {
    const durationEl = document.getElementById(durationId);
    const metaEl = document.getElementById(metaId);
    if (!durationEl || !metaEl) return;

    if (!versionId) {
        durationEl.textContent = '—';
        metaEl.textContent = 'стоимость — руб., задач —';
        return;
    }

    try {
        const res = await fetch(`/api/process/${versionId}/metrics`);
        if (!res.ok) throw new Error('Ошибка загрузки метрик');
        const history = await res.json();

        if (!history || history.length === 0) {
            durationEl.textContent = '—';
            metaEl.textContent = 'стоимость — руб., задач —';
            return;
        }

        const last = history[history.length - 1];
        durationEl.textContent = last.totalDuration ?? '—';
        metaEl.textContent = `стоимость ${last.totalCost ?? '—'} руб., задач ${last.taskCount ?? '—'}`;
    } catch (err) {
        console.error('Ошибка загрузки превью метрик:', err);
        durationEl.textContent = '—';
        metaEl.textContent = 'стоимость — руб., задач —';
    }
}

// ===== Загрузка метрик и отрисовка графика + KPI =====
async function loadMetrics(id) {
    const res = await fetch(`/api/process/${id}/metrics`);
    // Если ответ не Ok
    if (!res.ok) {
        chartBlock.style.display = 'none'; // Скрыть график
        noDataMsg.style.display = 'block'; // Показать сообщение("нет изображения")
        kpiCards.style.display = 'none'; // Скрыть карточки
        bottleneckBlock.style.display = 'none'; // Скрыть bottleneck
        return;
    }

    const history = await res.json();
    // Если данных нет
    if (!history || history.length === 0) {
        chartBlock.style.display = 'none';
        noDataMsg.style.display = 'block';
        kpiCards.style.display = 'none';
        bottleneckBlock.style.display = 'none';
        return;
    }

    chartBlock.style.display = 'block'; // Отобразить график
    noDataMsg.style.display = 'none'; // Скрыть изображение
    kpiCards.style.display = 'grid'; // Отобразить карточки

    // Последний снимок — для KPI(карточки) и узкого места(bottleneck)
    const last = history[history.length - 1];
    document.getElementById('kpi-duration').textContent = last.totalDuration;
    document.getElementById('kpi-cost').textContent = last.totalCost;
    document.getElementById('kpi-tasks').textContent = last.taskCount;

    // Дельта между предпоследним и последним
    if (history.length >= 2) {
        const prev = history[history.length - 2];
        const delta = prev.totalDuration > 0
            ? Math.round((last.totalDuration - prev.totalDuration) / prev.totalDuration * 100 * 10) / 10
            : 0;
        document.getElementById('kpi-delta').innerHTML = formatDelta(delta);
    } else {
        document.getElementById('kpi-delta').textContent = '—';
    }

    // Узкие места (пока — просто самая долгая задача из последнего снимка)
    const bottlenecks = Array.isArray(last.bottlenecks) ? last.bottlenecks : [];
    if (bottlenecks.length) {
        bottleneckBlock.style.display = 'block';
        renderBottlenecks(bottlenecks);
    } else if (last.bottleneckName && last.bottleneckDuration > 0) {
        // fallback на старые поля
        bottleneckBlock.style.display = 'block';
        renderBottlenecks([{
            name: last.bottleneckName,
            department: last.bottleneckDepartment || '',
            reason: last.bottleneckReason || '',
            duration: last.bottleneckDuration
        }]);
    } else {
        bottleneckBlock.style.display = 'none';
    }

    // ===== График =====
    // массив подписей на графике
    const labels = history.map(h => new Date(h.recordedAt).toLocaleString());
    // массив значений длительности
    const durations = history.map(h => h.totalDuration);
    // массив значений стоимости
    const costs = history.map(h => h.totalCost);

    // Удаление предыдущего графика
    if (chartInstance) chartInstance.destroy();

    chartInstance = new Chart(canvas.getContext('2d'), {
        type: 'line',
        data: {
            labels,
            datasets: [
                {
                    label: 'Длительность (мин.)',
                    data: durations,
                    borderColor: '#2874A6',
                    backgroundColor: 'rgba(40, 116, 166, 0.1)',
                    fill: true,
                    tension: 0.3
                },
                {
                    label: 'Стоимость (руб.)',
                    data: costs,
                    borderColor: '#239B56',
                    backgroundColor: 'rgba(35, 155, 86, 0.1)',
                    fill: true,
                    tension: 0.3,
                    yAxisID: 'y1'
                }
            ]
        },
        // Пояснения при наведении
        options: {
            responsive: true,
            interaction: { mode: 'index', intersect: false },
            plugins: {
                legend: { position: 'top' },
                title: { display: true, text: 'История метрик по сохранениям' }
            },
            scales: {
                y: { type: 'linear', position: 'left', title: { display: true, text: 'Длительность (мин.)' } },
                y1: { type: 'linear', position: 'right', title: { display: true, text: 'Стоимость (руб.)' }, grid: { drawOnChartArea: false } }
            }
        }
    });
}

// ===== Сравнение As-Is vs To-Be =====
compareBtn.addEventListener('click', async () => {
    const fromId = fromSelect.value;
    const toId = toSelect.value;

    if (!fromId || !toId) {
        alert('Выберите обе версии для сравнения');
        return;
    }

    const res = await fetch(`/api/process/compare?fromId=${fromId}&toId=${toId}`);
    if (!res.ok) {
        alert('Ошибка при сравнении');
        return;
    }

    const data = await res.json();
    compareResult.style.display = 'block';
    updateCompareHeaders();

    compareTbody.innerHTML = `
        <tr>
            <td>Длительность (мин.)</td>
            <td>${data.from.duration}</td>
            <td>${data.to.duration}</td>
            <td>${formatDelta(data.delta.durationPercent)}</td>
        </tr>
        <tr>
            <td>Стоимость (руб.)</td>
            <td>${data.from.cost}</td>
            <td>${data.to.cost}</td>
            <td>${formatDelta(data.delta.costPercent)}</td>
        </tr>
        <tr>
            <td>Количество задач</td>
            <td>${data.from.tasks}</td>
            <td>${data.to.tasks}</td>
            <td>${formatDelta(data.delta.tasksPercent)}</td>
        </tr>
    `;
});
// ===== Кнопка обмена версий As-Is / To-Be =====
const compareSwapBtn = document.getElementById('compare-swap-btn');
if (compareSwapBtn) {
    compareSwapBtn.addEventListener('click', () => {
        const fromVal = fromSelect.value;
        const toVal = toSelect.value;

        if (!fromVal && !toVal) return;

        fromSelect.value = toVal;
        toSelect.value = fromVal;

        loadVersionMetricsPreview(fromSelect.value, 'from-duration', 'from-meta');
        loadVersionMetricsPreview(toSelect.value, 'to-duration', 'to-meta');
        updateCompareHeaders();
        // Скрыть старый результат сравнения, т.к. версии поменялись
        compareResult.style.display = 'none';
    });
}

// ===== Обработчик кнопки выбора процесса =====
if (familySelectBtn && familySelectMenu) {
    familySelectBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const wasOpen = !familySelectMenu.hidden;
        closeAllMenus();
        if (wasOpen) return;

        familySelectMenu.hidden = false;
        familySelectBtn.setAttribute('aria-expanded', 'true');
        if (familySearch) setTimeout(() => familySearch.focus(), 0);
    });
}

// ===== Поиск процесса по названию =====
if (familySearch) {
    familySearch.addEventListener('input', () => {
        applySearchFilter(familySelectList, familySearch.value);
    });
}

// ===== Обновление превью при смене версии =====
if (fromSelect) {
    fromSelect.addEventListener('change', () => {
        loadVersionMetricsPreview(fromSelect.value, 'from-duration', 'from-meta');
        updateCompareHeaders();
    });
}
if (toSelect) {
    toSelect.addEventListener('change', () => {
        loadVersionMetricsPreview(toSelect.value, 'to-duration', 'to-meta');
        updateCompareHeaders();
    });
}

// ===== Обработчик выбора схемы для графика =====
selectMetrics.addEventListener('change', () => {
    const id = selectMetrics.value;
    const exportPdfBtn = document.getElementById('metrics-export-pdf-btn');
    // Кнопка "Открыть версию" активна только при выбранной схеме
    if (versionsMenuBtn) versionsMenuBtn.disabled = !id;
    // Кнопка "Экспорт PDF" активна только при выбранной схеме
    if (exportPdfBtn) {
        exportPdfBtn.disabled = !id;
        exportPdfBtn.style.display = id ? 'inline-flex' : 'none';
    }
    updateCurrentDiagramInfo(id);
    if (!id) {
        chartBlock.style.display = 'none';
        noDataMsg.style.display = 'none';
        kpiCards.style.display = 'none';
        bottleneckBlock.style.display = 'none';
        // Сброс списка версий
        if (versionsList) versionsList.innerHTML = '<p class="dropdown-empty">Выберите схему</p>';
        return;
    }
    loadMetrics(id);
});

// ===== Загрузка списка семей при старте =====
loadFamiliesAndLists();

// ===== Обработчики меню "Открыть схему" / "Открыть версию" =====
if (openMenuBtn && openMenu) {
    openMenuBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const wasOpen = !openMenu.hidden;
        closeAllMenus();
        if (wasOpen) return;

        openMenu.hidden = false;
        openMenuBtn.setAttribute('aria-expanded', 'true');
        await loadOpenMenuList();
        if (openSearch) setTimeout(() => openSearch.focus(), 0);
    });
}
if (versionsMenuBtn && versionsMenu) {
    versionsMenuBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (versionsMenuBtn.disabled) return;

        const wasOpen = !versionsMenu.hidden;
        closeAllMenus();
        if (wasOpen) return;

        versionsMenu.hidden = false;
        versionsMenuBtn.setAttribute('aria-expanded', 'true');
        await loadVersionsMenuList();
        if (versionsSearch) setTimeout(() => versionsSearch.focus(), 0);
    });
}
// Закрытие меню по клику вне .editor-dropdown
document.addEventListener('click', (e) => {
    if (!e.target.closest('.editor-dropdown')) closeAllMenus();
});
// Закрытие по Esc
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeAllMenus();
});
// Начальное состояние кнопки "Открыть версию"
if (versionsMenuBtn) versionsMenuBtn.disabled = !(selectMetrics && selectMetrics.value);

// ===== Подпись названия выбранной схемы и ее версии =====
function updateCurrentDiagramInfo(id) {
    if (!currentDiagramInfo) return;

    if (!id) {
        currentDiagramInfo.hidden = true;
        currentDiagramName.textContent = '—';
        currentDiagramVersion.textContent = '';
        return;
    }

    // в familiesCache по id версии
    let foundName = null;
    let foundVersion = null;

    familiesCache.forEach(family => {
        family.versions.forEach(v => {
            if (String(v.id) === String(id)) {
                foundName = family.name;
                foundVersion = v.version;
            }
        });
    });

    currentDiagramInfo.hidden = false;
    currentDiagramName.textContent = foundName || 'Схема';
    currentDiagramVersion.textContent = foundVersion != null ? `V${foundVersion}` : '';
}

// ===== Отрисовка рейтинга узких мест =====
function renderBottlenecks(items) {
    const list = document.getElementById('bottlenecks-list');
    if (!list) return;

    list.innerHTML = '';

    if (!items || !items.length) {
        list.innerHTML = '<p class="dropdown-empty">Нет данных по узким местам</p>';
        return;
    }

    // Сортировка по убыванию ожидания
    const sorted = [...items].sort((a, b) => (b.duration ?? 0) - (a.duration ?? 0));
    const maxDuration = sorted[0]?.duration || 1;

    sorted.forEach((item, index) => {
        const duration = item.duration ?? 0;
        const pct = Math.max(6, Math.round((duration / maxDuration) * 100));

        // Порог цвета
        let level = 'low';
        if (pct >= 70) level = 'high';
        else if (pct >= 35) level = 'mid';

        const row = document.createElement('div');
        row.className = 'bottleneck-item';
        const rawName = (item.name || '').trim();
        const displayName = /^activity_/i.test(rawName)
            ? 'Задача ' + rawName.replace(/^activity_/i, '')
            : (rawName || 'Без названия');


        row.innerHTML = ` <div class="bottleneck-index">${String(index + 1).padStart(2, '0')}</div>
            <div class="bottleneck-main">
                <div class="bottleneck-name-line">
                    <span class="bottleneck-name">${item.name || '—'}</span>
                    ${item.department ? `<span class="bottleneck-dept">· ${item.department}</span>` : ''}
                </div>
                ${item.reason ? `<div class="bottleneck-reason">${item.reason}</div>` : ''}
                <div class="bottleneck-bar-wrap">
                    <div class="bottleneck-bar bottleneck-bar--${level}" style="width:${pct}%"></div>
                </div>
            </div>
            <div class="bottleneck-value bottleneck-value--${level}">${formatDuration(duration)}</div>`;

        list.appendChild(row);
    });
}

// ===== Обновление заголовков таблицы сравнения как было и как будет по выбранным версиям =====
function updateCompareHeaders() {
    const thFrom = document.getElementById('compare-th-from');
    const thTo = document.getElementById('compare-th-to');
    if (!thFrom || !thTo) return;

    const fromText = fromSelect?.selectedOptions?.[0]?.textContent || 'V1';
    const toText = toSelect?.selectedOptions?.[0]?.textContent || 'V2';

    // "V1" / "V2" из текста вида "V2 — ттт"
    const fromMatch = fromText.match(/^V\d+/i);
    const toMatch = toText.match(/^V\d+/i);

    thFrom.textContent = fromMatch ? fromMatch[0] : 'V1';
    thTo.textContent = toMatch ? toMatch[0] : 'V2';
}

// ===== Экспорт PDF =====
const exportPdfBtn = document.getElementById('metrics-export-pdf-btn');
if (exportPdfBtn) {
    exportPdfBtn.addEventListener('click', () => {
        const id = selectMetrics ? selectMetrics.value : '';
        if (!id) return;
        window.open(`/api/report/metrics/${id}`, '_blank');
    });
}