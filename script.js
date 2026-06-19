// ========================================
// 画面の要素を取得（HTMLの id と対応）
// ========================================
const taskNameInput = document.getElementById("taskName");
const taskDateInput = document.getElementById("taskDate");
const startTimeInput = document.getElementById("startTime");
const endTimeInput = document.getElementById("endTime");
const taskStatusInput = document.getElementById("taskStatus");
const addButton = document.getElementById("addButton");
const taskList = document.getElementById("taskList");
const listSummary = document.getElementById("listSummary");
const dateNav = document.getElementById("dateNav");
const jumpTodayBtn = document.getElementById("jumpTodayBtn");
const hideCompletedCheckbox = document.getElementById("hideCompleted");
const filterButtons = document.querySelectorAll(".filter-btn");

// localStorage に保存するときのキー名
const STORAGE_KEY = "businessTaskList";

// 15分刻みの時刻リスト（例: ["00:00", "00:15", ... "23:45"]）
const TIME_OPTIONS = generateTimeOptions(15);

// 進捗状況の表示名
const STATUS_LABELS = {
  not_started: "未着手",
  in_progress: "作業中",
  completed: "完了",
};

// メモリ上で管理するタスク一覧
let tasks = [];

// 一覧の表示設定
let currentFilter = "all"; // all / today / week
let hideCompleted = false;

// 折りたたみ状態（日付文字列 → true=閉じている）
const collapsedDates = {};

// ドラッグ＆ドロップ中のタスクID
let draggedTaskId = null;

// ========================================
// ページ読み込み時の処理
// ========================================
document.addEventListener("DOMContentLoaded", function () {
  taskDateInput.value = getTodayString();

  // 15分刻みの選択肢をプルダウンにセット
  populateTimeSelects();

  loadTasksFromStorage();
  normalizeTaskOrders();

  setupTimeInputHelpers();
  setupFilterControls();

  renderTasks();
});

addButton.addEventListener("click", addTask);

taskNameInput.addEventListener("keydown", function (event) {
  if (event.key === "Enter") {
    addTask();
  }
});

jumpTodayBtn.addEventListener("click", function () {
  scrollToDate(getTodayString());
});

// ========================================
// 15分刻みの時刻リストを作る
// ========================================
function generateTimeOptions(intervalMinutes) {
  const options = [];

  for (let hour = 0; hour < 24; hour++) {
    for (let minute = 0; minute < 60; minute += intervalMinutes) {
      const hourText = String(hour).padStart(2, "0");
      const minuteText = String(minute).padStart(2, "0");
      options.push(hourText + ":" + minuteText);
    }
  }

  return options;
}

// 開始・終了時間の select に選択肢を入れる
function populateTimeSelects() {
  fillTimeSelect(startTimeInput, "開始を選択", "09:00");
  fillTimeSelect(endTimeInput, "終了を選択", "10:00");
}

function fillTimeSelect(selectElement, placeholder, defaultValue) {
  selectElement.innerHTML = "";

  const placeholderOption = document.createElement("option");
  placeholderOption.value = "";
  placeholderOption.textContent = placeholder;
  selectElement.appendChild(placeholderOption);

  TIME_OPTIONS.forEach(function (time) {
    const option = document.createElement("option");
    option.value = time;
    option.textContent = time;
    selectElement.appendChild(option);
  });

  selectElement.value = defaultValue;
}

// ========================================
// 時間入力の操作性を上げる設定
// ========================================
function setupTimeInputHelpers() {
  // 開始時間を変えたら、終了時間を自動で「1時間後」に合わせる
  startTimeInput.addEventListener("change", function () {
    autoSetEndTimeFromStart(60);
  });

  // 「よく使う時間」ボタン
  document.querySelectorAll(".shortcut-btn").forEach(function (button) {
    button.addEventListener("click", function () {
      startTimeInput.value = button.dataset.start;
      endTimeInput.value = button.dataset.end;
    });
  });

  // 「所要時間」ボタン（開始時間 + ○分 → 終了時間）
  document.querySelectorAll(".duration-btn").forEach(function (button) {
    button.addEventListener("click", function () {
      const minutes = Number(button.dataset.minutes);

      if (startTimeInput.value === "") {
        alert("先に開始時間を選んでください");
        return;
      }

      endTimeInput.value = addMinutesToTime(startTimeInput.value, minutes);
    });
  });
}

// 開始時間から指定分後の時刻を返す（15分刻みに丸める）
function addMinutesToTime(timeString, minutesToAdd) {
  const parts = timeString.split(":");
  const totalMinutes = Number(parts[0]) * 60 + Number(parts[1]) + minutesToAdd;

  // 24時を超えたら 23:45 に収める
  const clampedMinutes = Math.min(totalMinutes, 23 * 60 + 45);
  const hour = Math.floor(clampedMinutes / 60);
  const minute = clampedMinutes % 60;

  const roundedMinute = Math.round(minute / 15) * 15;
  const finalHour = roundedMinute === 60 ? hour + 1 : hour;
  const finalMinute = roundedMinute === 60 ? 0 : roundedMinute;

  if (finalHour >= 24) {
    return "23:45";
  }

  return String(finalHour).padStart(2, "0") + ":" + String(finalMinute).padStart(2, "0");
}

// 終了時間が未設定、または開始より前なら自動設定
function autoSetEndTimeFromStart(defaultDurationMinutes) {
  if (startTimeInput.value === "") {
    return;
  }

  if (endTimeInput.value === "" || endTimeInput.value <= startTimeInput.value) {
    endTimeInput.value = addMinutesToTime(startTimeInput.value, defaultDurationMinutes);
  }
}

// ========================================
// フィルター・表示設定
// ========================================
function setupFilterControls() {
  filterButtons.forEach(function (button) {
    button.addEventListener("click", function () {
      currentFilter = button.dataset.filter;

      filterButtons.forEach(function (item) {
        item.classList.toggle("active", item === button);
      });

      renderTasks();
    });
  });

  hideCompletedCheckbox.addEventListener("change", function () {
    hideCompleted = hideCompletedCheckbox.checked;
    renderTasks();
  });
}

// ========================================
// タスクを追加する
// ========================================
function addTask() {
  const name = taskNameInput.value.trim();
  const date = taskDateInput.value;
  const startTime = startTimeInput.value;
  const endTime = endTimeInput.value;
  const status = taskStatusInput.value;

  if (name === "") {
    alert("タスク名を入力してください");
    return;
  }

  if (date === "") {
    alert("日付を選択してください");
    return;
  }

  if (startTime === "") {
    alert("開始時間を選択してください");
    return;
  }

  if (endTime === "") {
    alert("終了時間を選択してください");
    return;
  }

  if (endTime <= startTime) {
    alert("終了時間は開始時間より後に設定してください");
    return;
  }

  const sameDateTasks = tasks.filter(function (item) {
    return item.date === date;
  });

  const newTask = {
    id: Date.now().toString(),
    name: name,
    date: date,
    startTime: startTime,
    endTime: endTime,
    status: status,
    order: sameDateTasks.length,
  };

  tasks.push(newTask);
  saveTasksToStorage();
  renderTasks();

  taskNameInput.value = "";
  startTimeInput.value = "09:00";
  endTimeInput.value = "10:00";
  taskStatusInput.value = "not_started";
  taskNameInput.focus();

  scrollToDate(date);
}

function updateTaskStatus(taskId, newStatus) {
  const task = tasks.find(function (item) {
    return item.id === taskId;
  });

  if (task) {
    task.status = newStatus;
    saveTasksToStorage();
    renderTasks();
  }
}

function deleteTask(taskId) {
  if (!confirm("このタスクを削除しますか？")) {
    return;
  }

  tasks = tasks.filter(function (item) {
    return item.id !== taskId;
  });

  normalizeTaskOrders();
  saveTasksToStorage();
  renderTasks();
}

// ========================================
// 画面にタスク一覧を描画する
// ========================================
function renderTasks() {
  taskList.innerHTML = "";

  const visibleTasks = getVisibleTasks();
  updateListSummary(visibleTasks);
  renderDateNav(visibleTasks);

  if (visibleTasks.length === 0) {
    const emptyMessage = document.createElement("p");
    emptyMessage.className = "empty-message";
    emptyMessage.textContent = getEmptyMessage();
    taskList.appendChild(emptyMessage);
    jumpTodayBtn.hidden = true;
    return;
  }

  const groupedByDate = groupTasksByDate(visibleTasks);
  const sortedDates = Object.keys(groupedByDate).sort();
  const today = getTodayString();

  sortedDates.forEach(function (date) {
    const dateTasks = sortTasksInDate(groupedByDate[date]);
    const dateGroup = createDateGroup(date, dateTasks, today);
    taskList.appendChild(dateGroup);
  });

  // 今日のセクションが画面外なら「今日へ」ボタンを表示
  updateJumpTodayButton(today);
}

function getVisibleTasks() {
  return tasks.filter(function (task) {
    if (hideCompleted && task.status === "completed") {
      return false;
    }

    if (currentFilter === "today") {
      return task.date === getTodayString();
    }

    if (currentFilter === "week") {
      return isDateInCurrentWeek(task.date);
    }

    return true;
  });
}

function getEmptyMessage() {
  if (tasks.length === 0) {
    return "タスクがありません。上のフォームから追加してください。";
  }

  if (hideCompleted) {
    return "表示できるタスクがありません（完了タスクを非表示中）。";
  }

  if (currentFilter === "today") {
    return "今日のタスクはありません。";
  }

  if (currentFilter === "week") {
    return "今週のタスクはありません。";
  }

  return "表示できるタスクがありません。";
}

function updateListSummary(visibleTasks) {
  const dateCount = new Set(visibleTasks.map(function (task) {
    return task.date;
  })).size;

  const completedCount = visibleTasks.filter(function (task) {
    return task.status === "completed";
  }).length;

  listSummary.textContent =
    dateCount + "日分 · " +
    visibleTasks.length + "件（完了 " + completedCount + "件）";
}

function renderDateNav(visibleTasks) {
  const dates = Array.from(new Set(visibleTasks.map(function (task) {
    return task.date;
  }))).sort();

  dateNav.innerHTML = "";

  if (dates.length <= 1) {
    dateNav.hidden = true;
    return;
  }

  dateNav.hidden = false;
  const today = getTodayString();

  dates.forEach(function (date) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "date-nav-btn";

    if (date === today) {
      button.classList.add("is-today");
    }

    button.textContent = formatDateShort(date);
    button.addEventListener("click", function () {
      scrollToDate(date);
    });

    dateNav.appendChild(button);
  });
}

function createDateGroup(date, dateTasks, today) {
  const dateGroup = document.createElement("section");
  dateGroup.className = "date-group";
  dateGroup.dataset.date = date;
  dateGroup.id = "date-" + date;

  if (date === today) {
    dateGroup.classList.add("is-today");
  } else if (date < today) {
    dateGroup.classList.add("is-past");
  }

  // 過去の日付は最初から折りたたむ（今日・未来は開く）
  const isCollapsed = collapsedDates[date] === true || (date < today && collapsedDates[date] !== false);

  if (isCollapsed) {
    dateGroup.classList.add("is-collapsed");
  }

  const headingButton = document.createElement("button");
  headingButton.type = "button";
  headingButton.className = "date-heading";
  headingButton.setAttribute("aria-expanded", String(!isCollapsed));

  const headingText = document.createElement("span");
  headingText.className = "date-heading-text";
  headingText.textContent = formatDateHeading(date);

  const badge = document.createElement("span");
  badge.className = "date-badge";
  badge.textContent = dateTasks.length + "件";

  const collapseIcon = document.createElement("span");
  collapseIcon.className = "collapse-icon";
  collapseIcon.textContent = "▼";

  headingButton.appendChild(headingText);
  headingButton.appendChild(badge);
  headingButton.appendChild(collapseIcon);

  headingButton.addEventListener("click", function () {
    const nowCollapsed = !dateGroup.classList.contains("is-collapsed");
    dateGroup.classList.toggle("is-collapsed", nowCollapsed);
    headingButton.setAttribute("aria-expanded", String(!nowCollapsed));
    collapsedDates[date] = nowCollapsed;
  });

  const dropHint = document.createElement("p");
  dropHint.className = "drop-hint";
  dropHint.textContent = "ここにドロップするとこの日付に移動できます";

  const ul = document.createElement("ul");
  ul.className = "task-items";
  ul.dataset.date = date;

  dateTasks.forEach(function (task) {
    ul.appendChild(createTaskElement(task));
  });

  setupListDragAndDrop(ul, date);
  setupDateGroupDropTarget(dateGroup, date);

  dateGroup.appendChild(headingButton);
  dateGroup.appendChild(dropHint);
  dateGroup.appendChild(ul);

  return dateGroup;
}

// ========================================
// ドラッグ＆ドロップ
// ========================================
function createTaskElement(task) {
  const li = document.createElement("li");
  li.className = "task-item";
  li.dataset.taskId = task.id;

  if (task.status === "completed") {
    li.classList.add("completed");
  }

  const dragHandle = document.createElement("span");
  dragHandle.className = "drag-handle";
  dragHandle.textContent = "⋮⋮";
  dragHandle.title = "ドラッグして並べ替え";
  dragHandle.draggable = true;

  const infoDiv = document.createElement("div");
  infoDiv.className = "task-info";

  const nameP = document.createElement("p");
  nameP.className = "task-name";
  nameP.textContent = task.name;

  const timeP = document.createElement("p");
  timeP.className = "task-time";
  timeP.textContent = task.startTime + " 〜 " + task.endTime;

  infoDiv.appendChild(nameP);
  infoDiv.appendChild(timeP);

  const statusSelect = document.createElement("select");
  statusSelect.className = "status-select " + task.status;

  Object.keys(STATUS_LABELS).forEach(function (statusKey) {
    const option = document.createElement("option");
    option.value = statusKey;
    option.textContent = STATUS_LABELS[statusKey];

    if (statusKey === task.status) {
      option.selected = true;
    }

    statusSelect.appendChild(option);
  });

  statusSelect.addEventListener("change", function () {
    updateTaskStatus(task.id, statusSelect.value);
  });

  const deleteButton = document.createElement("button");
  deleteButton.type = "button";
  deleteButton.className = "delete-button";
  deleteButton.textContent = "削除";
  deleteButton.addEventListener("click", function () {
    deleteTask(task.id);
  });

  // ドラッグ開始（⋮⋮ ハンドルをつかんだときだけ）
  dragHandle.addEventListener("dragstart", function (event) {
    draggedTaskId = task.id;
    li.classList.add("is-dragging");
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", task.id);
  });

  // ドラッグ終了
  dragHandle.addEventListener("dragend", function () {
    draggedTaskId = null;
    li.classList.remove("is-dragging");
    clearDragOverStyles();
  });

  li.appendChild(dragHandle);
  li.appendChild(infoDiv);
  li.appendChild(statusSelect);
  li.appendChild(deleteButton);

  return li;
}

function setupListDragAndDrop(listElement, date) {
  listElement.addEventListener("dragover", function (event) {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";

    const afterElement = getDragAfterElement(listElement, event.clientY);
    const draggingElement = document.querySelector(".task-item.is-dragging");

    if (!draggingElement) {
      return;
    }

    if (afterElement == null) {
      listElement.appendChild(draggingElement);
    } else {
      listElement.insertBefore(draggingElement, afterElement);
    }
  });

  listElement.addEventListener("drop", function (event) {
    event.preventDefault();
    event.stopPropagation();
    const taskId = event.dataTransfer.getData("text/plain") || draggedTaskId;

    if (!taskId) {
      return;
    }

    moveTaskToDate(taskId, date);
    applyOrderFromList(listElement, date);
    saveTasksToStorage();
    renderTasks();
  });
}

function setupDateGroupDropTarget(dateGroup, date) {
  dateGroup.addEventListener("dragover", function (event) {
    if (!draggedTaskId) {
      return;
    }

    event.preventDefault();
    dateGroup.classList.add("is-drop-target");
  });

  dateGroup.addEventListener("dragleave", function (event) {
    if (!dateGroup.contains(event.relatedTarget)) {
      dateGroup.classList.remove("is-drop-target");
    }
  });

  dateGroup.addEventListener("drop", function (event) {
    event.preventDefault();
    dateGroup.classList.remove("is-drop-target");

    const taskId = event.dataTransfer.getData("text/plain") || draggedTaskId;

    if (!taskId) {
      return;
    }

    moveTaskToDate(taskId, date);

    const listElement = dateGroup.querySelector(".task-items");
    applyOrderFromList(listElement, date);

    collapsedDates[date] = false;
    saveTasksToStorage();
    renderTasks();
  });
}

function getDragAfterElement(listElement, mouseY) {
  const draggableElements = Array.from(listElement.querySelectorAll(".task-item:not(.is-dragging)"));

  let closestElement = null;
  let closestOffset = Number.NEGATIVE_INFINITY;

  draggableElements.forEach(function (child) {
    const box = child.getBoundingClientRect();
    const offset = mouseY - box.top - box.height / 2;

    if (offset < 0 && offset > closestOffset) {
      closestOffset = offset;
      closestElement = child;
    }
  });

  return closestElement;
}

function moveTaskToDate(taskId, newDate) {
  const task = tasks.find(function (item) {
    return item.id === taskId;
  });

  if (task) {
    task.date = newDate;
  }
}

function applyOrderFromList(listElement, date) {
  const orderedIds = Array.from(listElement.querySelectorAll(".task-item")).map(function (item) {
    return item.dataset.taskId;
  });

  orderedIds.forEach(function (taskId, index) {
    const task = tasks.find(function (item) {
      return item.id === taskId;
    });

    if (task) {
      task.date = date;
      task.order = index;
    }
  });

  normalizeTaskOrders();
}

function clearDragOverStyles() {
  document.querySelectorAll(".task-item.is-drag-over").forEach(function (item) {
    item.classList.remove("is-drag-over");
  });

  document.querySelectorAll(".date-group.is-drop-target").forEach(function (item) {
    item.classList.remove("is-drop-target");
  });
}

// ========================================
// 並び順の管理
// ========================================
function sortTasksInDate(dateTasks) {
  return dateTasks.slice().sort(function (a, b) {
    if (a.order !== b.order) {
      return a.order - b.order;
    }

    return a.startTime.localeCompare(b.startTime);
  });
}

function normalizeTaskOrders() {
  const groupedByDate = groupTasksByDate(tasks);

  Object.keys(groupedByDate).forEach(function (date) {
    const sorted = groupedByDate[date].slice().sort(function (a, b) {
      if (a.order !== b.order) {
        return a.order - b.order;
      }

      return a.startTime.localeCompare(b.startTime);
    });

    sorted.forEach(function (task, index) {
      task.order = index;
    });
  });
}

function groupTasksByDate(taskArray) {
  const groups = {};

  taskArray.forEach(function (task) {
    if (typeof task.order !== "number") {
      task.order = 0;
    }

    if (!groups[task.date]) {
      groups[task.date] = [];
    }

    groups[task.date].push(task);
  });

  return groups;
}

// ========================================
// 日付ジャンプ・表示補助
// ========================================
function scrollToDate(date) {
  const target = document.getElementById("date-" + date);

  if (!target) {
    return;
  }

  collapsedDates[date] = false;
  target.classList.remove("is-collapsed");

  const heading = target.querySelector(".date-heading");
  if (heading) {
    heading.setAttribute("aria-expanded", "true");
  }

  target.scrollIntoView({ behavior: "smooth", block: "start" });
  updateJumpTodayButton(getTodayString());
}

function updateJumpTodayButton(today) {
  const todaySection = document.getElementById("date-" + today);

  if (!todaySection || currentFilter === "today") {
    jumpTodayBtn.hidden = true;
    return;
  }

  const rect = todaySection.getBoundingClientRect();
  const isVisible = rect.top >= 0 && rect.bottom <= window.innerHeight;
  jumpTodayBtn.hidden = isVisible;
}

window.addEventListener("scroll", function () {
  updateJumpTodayButton(getTodayString());
}, { passive: true });

function isDateInCurrentWeek(dateString) {
  const today = new Date();
  const dayOfWeek = today.getDay();
  const mondayOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;

  const monday = new Date(today);
  monday.setHours(0, 0, 0, 0);
  monday.setDate(today.getDate() + mondayOffset);

  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);

  const targetParts = dateString.split("-");
  const targetDate = new Date(
    Number(targetParts[0]),
    Number(targetParts[1]) - 1,
    Number(targetParts[2])
  );

  return targetDate >= monday && targetDate <= sunday;
}

// ========================================
// localStorage への保存・読み込み
// ========================================
function saveTasksToStorage() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
}

function loadTasksFromStorage() {
  const savedData = localStorage.getItem(STORAGE_KEY);

  if (!savedData) {
    tasks = [];
    return;
  }

  try {
    tasks = JSON.parse(savedData);

    if (!Array.isArray(tasks)) {
      tasks = [];
    }
  } catch (error) {
    tasks = [];
  }
}

// ========================================
// 日付・時刻の表示用ヘルパー
// ========================================
function getTodayString() {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return year + "-" + month + "-" + day;
}

function formatDateHeading(dateString) {
  const dateParts = dateString.split("-");
  const year = Number(dateParts[0]);
  const month = Number(dateParts[1]);
  const day = Number(dateParts[2]);

  const date = new Date(year, month - 1, day);
  const weekdays = ["日", "月", "火", "水", "木", "金", "土"];
  const weekday = weekdays[date.getDay()];
  const today = getTodayString();

  let label = month + "月" + day + "日（" + weekday + "）";

  if (dateString === today) {
    label = "今日 · " + label;
  } else if (dateString === getTomorrowString()) {
    label = "明日 · " + label;
  } else if (dateString === getYesterdayString()) {
    label = "昨日 · " + label;
  }

  return label;
}

function formatDateShort(dateString) {
  const dateParts = dateString.split("-");
  const month = Number(dateParts[1]);
  const day = Number(dateParts[2]);
  const date = new Date(Number(dateParts[0]), month - 1, day);
  const weekdays = ["日", "月", "火", "水", "木", "金", "土"];
  const weekday = weekdays[date.getDay()];

  if (dateString === getTodayString()) {
    return "今日";
  }

  return month + "/" + day + "(" + weekday + ")";
}

function getTomorrowString() {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  return formatDateToString(tomorrow);
}

function getYesterdayString() {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  return formatDateToString(yesterday);
}

function formatDateToString(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return year + "-" + month + "-" + day;
}
