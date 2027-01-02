const startModelSelect = document.getElementById('start-model-select');
const startBtn = document.getElementById('start-btn');
const instancesTbody = document.getElementById('instances-tbody');
const tasksBlock = document.getElementById('tasks-block');
const tasksTbody = document.getElementById('tasks-tbody');
const selectedInstanceId = document.getElementById('selected-instance-id');

let currentInstanceId = null;

// ===== Загрузка списка схем для запуска =====
async function loadModels() {
    const res = await fetch('/api/process/list');
    const list = await res.json();
    startModelSelect.innerHTML = '<option value="">-- Выберите схему для запуска --</option>';
    list.forEach(item => {
        const opt = document.createElement('option');
        opt.value = item.id;
        opt.textContent = `${item.name} V${item.version}`;
        startModelSelect.appendChild(opt);
    });
}

// ===== Загрузка экземпляров =====
async function loadInstances() {
    const res = await fetch('/api/execution/instances');
    const list = await res.json();

    instancesTbody.innerHTML = '';
    if (!list.length) {
        instancesTbody.innerHTML = '<tr><td colspan="6" class="text-muted">Экземпляров пока нет</td></tr>';
        return;
    }

    list.forEach(i => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>${i.id}</td>
            <td>${i.modelName}</td>
            <td>${i.status}</td>
            <td>${i.startedAt ? new Date(i.startedAt).toLocaleString() : ''}</td>
            <td>${i.completedAt ? new Date(i.completedAt).toLocaleString() : '—'}</td>
            <td>
                <button class="btn btn-sm btn-outline-primary" onclick="selectInstance(${i.id})">Задачи</button>
            </td>
        `;
        instancesTbody.appendChild(tr);
    });
}

// ===== Загрузка задач экземпляра =====
async function loadTasks(instanceId) {
    currentInstanceId = instanceId;
    selectedInstanceId.textContent = instanceId;
    tasksBlock.style.display = 'block';

    const res = await fetch(`/api/execution/instances/${instanceId}/tasks`);
    const tasks = await res.json();

    tasksTbody.innerHTML = '';
    if (!tasks.length) {
        tasksTbody.innerHTML = '<tr><td colspan="8" class="text-muted">Задач нет</td></tr>';
        return;
    }

    tasks.forEach(t => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>${t.id}</td>
            <td>${t.elementId}</td>
            <td>${t.taskName}</td>
            <td>${t.assigneeRole || '—'}</td>
            <td>${t.status}</td>
            <td>${t.createdAt ? new Date(t.createdAt).toLocaleString() : ''}</td>
            <td>${t.completedAt ? new Date(t.completedAt).toLocaleString() : '—'}</td>
            <td>
                ${t.status !== 'Done'
                ? `<button class="btn btn-sm btn-success" onclick="completeTask(${t.id})">Выполнить</button>`
                : ''}
            </td>
        `;
        tasksTbody.appendChild(tr);
    });
}

// ===== Запуск процесса =====
startBtn.addEventListener('click', async () => {
    const modelId = startModelSelect.value;
    if (!modelId) {
        alert('Выберите схему для запуска');
        return;
    }

    const res = await fetch(`/api/execution/start/${modelId}`, { method: 'POST' });
    if (!res.ok) {
        alert('Ошибка запуска процесса');
        return;
    }

    const data = await res.json();
    alert(`Процесс запущен. Экземпляр ID: ${data.instanceId}`);
    await loadInstances();
    await loadTasks(data.instanceId);
});

// ===== Завершение задачи =====
async function completeTask(taskId) {
    const res = await fetch(`/api/execution/task/${taskId}/complete`, { method: 'POST' });
    if (!res.ok) {
        alert('Ошибка выполнения задачи');
        return;
    }

    await loadTasks(currentInstanceId);
    await loadInstances();
}

// ===== Глобальные функции для onclick =====
window.selectInstance = loadTasks;
window.completeTask = completeTask;

// ===== Старт =====
loadModels();
loadInstances();