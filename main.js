document.addEventListener('DOMContentLoaded', function() {
  // Initialize Materialize components
  M.Tabs.init(document.querySelectorAll('.tabs'));
  M.Modal.init(document.querySelectorAll('.modal'), {
    preventScrolling: false,
    onOpenStart: function() { document.body.style.overflow = 'hidden'; },
    onCloseEnd: function() { document.body.style.overflow = ''; }
  });
  M.FormSelect.init(document.querySelectorAll('select'));
  M.Sidenav.init(document.querySelectorAll('.sidenav'));

  initTheme();
  initAccordion();
//   ---
// Инициализация подсказки-аккордеона Саати
const hintWrapper = document.querySelector('.ahp-hint-wrapper');
if (hintWrapper) {
  const trigger = hintWrapper.querySelector('.ahp-hint-trigger');
  trigger.addEventListener('click', function() {
    hintWrapper.classList.toggle('open');
  });
}
// ----
  buildPairwiseTable();   // создаём таблицу на основе сохранённой матрицы
  initializeCharts();
  loadHistory();
  updateRatingForm();     // синхронизация disabled

  document.getElementById('ratingForm').addEventListener('submit', function(e) {
    e.preventDefault();
    saveRating(false);
  });
  document.getElementById('categoryForm').addEventListener('change', function() {
    updateRatingForm();
    updateCharts();       // радар перестроится с учётом активных категорий
  });
  document.getElementById('themeToggle').addEventListener('change', toggleTheme);
});

// ---------- Глобальные константы ----------
const categories = ['wellbeing', 'home', 'work', 'street', 'weather', 'inanimate', 'living'];
const categoryLabels = {
  overall: 'Общая оценка',
  wellbeing: 'Самочувствие',
  home: 'Отношение дома',
  work: 'Отношение на работе',
  street: 'Отношение на улице',
  weather: 'Погода',
  inanimate: 'Неживая природа',
  living: 'Живая природа'
};
const RI = [0,0,0.58,0.9,1.12,1.24,1.32,1.41,1.45,1.49]; // random index для n=1..10

// ---------- Тема ----------
function initTheme() {
  const themeToggle = document.getElementById('themeToggle');
  const isDark = localStorage.getItem('theme') === 'dark';
  themeToggle.checked = isDark;
  if (isDark) document.body.setAttribute('data-theme', 'dark');
}
function toggleTheme() {
  const themeToggle = document.getElementById('themeToggle');
  if (themeToggle.checked) {
    document.body.setAttribute('data-theme', 'dark');
    localStorage.setItem('theme', 'dark');
  } else {
    document.body.removeAttribute('data-theme');
    localStorage.setItem('theme', 'light');
  }
}

// ---------- Аккордеон (мобильные) ----------
function initAccordion() {
  if (window.innerWidth > 700) return;
  document.querySelectorAll('.accordion').forEach(accordion => {
    const header = accordion.querySelector('.accordion-header');
    header.addEventListener('click', () => accordion.classList.toggle('active'));
  });
}
window.addEventListener('resize', initAccordion);

// ---------- Построение таблицы парных сравнений ----------
function buildPairwiseTable() {
  const tbody = document.querySelector('#pairwiseTable tbody');
  tbody.innerHTML = '';
  const savedMatrix = JSON.parse(localStorage.getItem('pairwiseMatrix')) || null;

  for (let i = 0; i < categories.length; i++) {
    const row = document.createElement('tr');
    let cells = `<td>${categoryLabels[categories[i]]}</td>`; // название строки

    for (let j = 0; j < categories.length; j++) {
      if (j === i) {
        cells += `<td>1</td>`;
      } else if (j < i) {
        cells += `<td></td>`; // нижний треугольник пустой
      } else {
        // верхний треугольник: input
        let value = '';
        if (savedMatrix && savedMatrix[i] && savedMatrix[i][j] !== undefined) {
          value = savedMatrix[i][j];
        }
        cells += `<td><input type="number" step="0.1" min="0.1" value="${value}" placeholder="1-9" title="Отношение критерия строки к критерию столбца (1 = равноценно, 9 = абсолютно важнее)" style="width:60px;"></td>`;
      }
    }
    row.innerHTML = cells;
    tbody.appendChild(row);
  }
}

// ---------- Сохранение весов через AHP ----------
function saveWeights() {
  const matrix = getMatrixFromTable();
  if (!matrix) return;
  
  const weights = calculateAHPWeights(matrix);
  if (!weights) return;
  
  // Проверка согласованности
  const cr = calculateConsistency(matrix, weights);
  const infoDiv = document.getElementById('consistencyInfo');
  if (cr !== null) {
    if (cr > 0.1) {
      infoDiv.className = 'warning';
      infoDiv.innerHTML = `⚠️ Низкая согласованность (CR = ${cr.toFixed(3)}). Рекомендуется пересмотреть парные сравнения.`;
    } else {
      infoDiv.className = 'ok';
      infoDiv.innerHTML = `✓ Согласованность приемлемая (CR = ${cr.toFixed(3)}).`;
    }
  } else {
    infoDiv.innerHTML = '';
  }

  // Сохраняем матрицу и веса
  localStorage.setItem('pairwiseMatrix', JSON.stringify(matrix));
  localStorage.setItem('categoryWeights', JSON.stringify(weights));
  M.toast({html: 'Веса сохранены. История будет пересчитана.'});
  
  // Автоматически пересчитываем историю
  recalcHistory();
}

function getMatrixFromTable() {
  const table = document.getElementById('pairwiseTable');
  const rows = table.querySelectorAll('tbody tr');
  const n = categories.length;
  const matrix = Array(n).fill().map(() => Array(n).fill(1));
  
  for (let i = 0; i < n; i++) {
    const cells = rows[i].querySelectorAll('td');
    for (let j = i+1; j < n; j++) {
      const input = cells[j].querySelector('input');
      let val = parseFloat(input.value);
      if (isNaN(val) || val <= 0) {
        M.toast({html: `Ошибка в ячейке (${i+1},${j+1}). Введите положительное число.`});
        return null;
      }
      matrix[i][j] = val;
      matrix[j][i] = 1 / val;
    }
  }
  return matrix;
}

function calculateAHPWeights(matrix) {
  const n = matrix.length;
  // суммы столбцов
  const colSums = matrix[0].map((_, col) => 
    matrix.reduce((sum, row) => sum + row[col], 0)
  );
  // проверка на нулевые суммы
  if (colSums.some(s => s === 0)) {
    M.toast({html: 'Обнаружено деление на ноль. Проверьте введённые значения.'});
    return null;
  }
  // нормализация и среднее по строкам
  const normalized = matrix.map(row => row.map((val, j) => val / colSums[j]));
  const weights = normalized.map(row => row.reduce((sum, val) => sum + val, 0) / n);
  return weights;
}

function calculateConsistency(matrix, weights) {
  const n = matrix.length;
  // λ_max = среднее(Aw / w)
  let lambdaMax = 0;
  for (let i = 0; i < n; i++) {
    let rowSum = 0;
    for (let j = 0; j < n; j++) {
      rowSum += matrix[i][j] * weights[j];
    }
    lambdaMax += rowSum / weights[i];
  }
  lambdaMax /= n;
  const CI = (lambdaMax - n) / (n - 1);
  if (n <= 2) return 0; // для 1-2 критериев CR = 0
  const CR = CI / RI[n-1];
  return CR;
}

// ---------- Пересчёт истории при изменении весов ----------
function recalcHistory() {
  let history = JSON.parse(localStorage.getItem('ratingHistory')) || [];
  if (history.length === 0) return;
  
  const weights = JSON.parse(localStorage.getItem('categoryWeights')) || Array(categories.length).fill(1/categories.length);
  
  history = history.map(item => {
    let weightedSum = 0, weightSum = 0;
    categories.forEach((cat, i) => {
      if (item.ratings[cat] !== null && item.ratings[cat] !== undefined) {
        weightedSum += item.ratings[cat] * weights[i];
        weightSum += weights[i];
      }
    });
    item.overall = weightSum > 0 ? (weightedSum / weightSum).toFixed(1) : '0';
    return item;
  });
  
  localStorage.setItem('ratingHistory', JSON.stringify(history));
  loadHistory();
  updateCharts();
  M.toast({html: 'История пересчитана с новыми весами.'});
}

// ---------- Сохранение оценки ----------
function saveRating(isModal = false) {
  const form = isModal ? document.getElementById('modalRatingForm') : document.getElementById('ratingForm');
  const date = form.querySelector(`#${isModal ? 'modal' : 'rating'}_date`).value;
  const ratings = {};
  let weightedSum = 0, weightSum = 0;
  const weights = JSON.parse(localStorage.getItem('categoryWeights')) || Array(categories.length).fill(1/categories.length);
  
  categories.forEach((cat, i) => {
    const input = form.querySelector(`#${isModal ? 'modal' : 'rating'}_${cat}`);
    if (input && document.getElementById(`cat_${cat}`).checked) {
      const value = parseInt(input.value) || 0;
      ratings[cat] = value;
      if (value > 0) {
        weightedSum += value * weights[i];
        weightSum += weights[i];
      }
    } else {
      ratings[cat] = null;
    }
  });
  
  if (!date || weightSum === 0) {
    M.toast({html: 'Заполните дату и хотя бы одну оценку!'});
    return;
  }
  
  const overall = weightSum > 0 ? (weightedSum / weightSum).toFixed(1) : '0';
  const ratingData = { date, ratings, overall };
  
  let history = JSON.parse(localStorage.getItem('ratingHistory')) || [];
  const existingIndex = history.findIndex(item => item.date === date);
  if (existingIndex >= 0) {
    history[existingIndex] = ratingData;
  } else {
    history.unshift(ratingData);
  }
  localStorage.setItem('ratingHistory', JSON.stringify(history));
  
  M.toast({html: 'Оценка сохранена!'});
  if (isModal) M.Modal.getInstance(document.getElementById('addRatingModal')).close();
  form.reset();
  loadHistory();
  updateCharts();
}

// ---------- История ----------
function loadHistory() {
  const history = JSON.parse(localStorage.getItem('ratingHistory')) || [];
  const tbody = document.getElementById('historyTable');
  tbody.innerHTML = '';
  
  history.sort((a, b) => new Date(b.date) - new Date(a.date));
  
  history.forEach(item => {
    const row = document.createElement('tr');
    const overall = parseFloat(item.overall);
    const status = overall > 7 ? 'Хорошо' : overall > 4 ? 'Нормально' : 'Плохо';
    row.innerHTML = `
      <td>${item.date}</td>
      <td>${item.overall}</td>
      <td>${status}</td>
      <td>
        <a href="#" class="btn-flat" onclick="editRating('${item.date}')"><i class="material-icons">edit</i></a>
        <a href="#" class="btn-flat" onclick="deleteRating('${item.date}')"><i class="material-icons">delete</i></a>
      </td>
    `;
    tbody.appendChild(row);
  });
}

function editRating(date) {
  const history = JSON.parse(localStorage.getItem('ratingHistory')) || [];
  const rating = history.find(item => item.date === date);
  if (!rating) return;
  
  const modal = M.Modal.getInstance(document.getElementById('addRatingModal'));
  const form = document.getElementById('modalRatingForm');
  form.querySelector('#modal_date').value = rating.date;
  categories.forEach(cat => {
    const input = form.querySelector(`#modal_${cat}`);
    if (input) input.value = rating.ratings[cat] || '';
  });
  M.updateTextFields();
  modal.open();
}

function deleteRating(date) {
  let history = JSON.parse(localStorage.getItem('ratingHistory')) || [];
  history = history.filter(item => item.date !== date);
  localStorage.setItem('ratingHistory', JSON.stringify(history));
  loadHistory();
  updateCharts();
  M.toast({html: 'Оценка удалена!'});
}

// ---------- Экспорт / Импорт ----------
function exportData() {
  const history = localStorage.getItem('ratingHistory') || '[]';
  const weights = localStorage.getItem('categoryWeights') || '[]';
  const matrix = localStorage.getItem('pairwiseMatrix') || '[]';
  const data = { ratingHistory: JSON.parse(history), categoryWeights: JSON.parse(weights), pairwiseMatrix: JSON.parse(matrix) };
  const blob = new Blob([JSON.stringify(data, null, 2)], {type: 'application/json'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'knowtomorrow_backup.json';
  a.click();
  URL.revokeObjectURL(url);
}

function importData(input) {
  const file = input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function(e) {
    try {
      const data = JSON.parse(e.target.result);
      if (data.ratingHistory) localStorage.setItem('ratingHistory', JSON.stringify(data.ratingHistory));
      if (data.categoryWeights) localStorage.setItem('categoryWeights', JSON.stringify(data.categoryWeights));
      if (data.pairwiseMatrix) {
        localStorage.setItem('pairwiseMatrix', JSON.stringify(data.pairwiseMatrix));
        buildPairwiseTable(); // обновить таблицу
      }
      loadHistory();
      updateCharts();
      M.toast({html: 'Данные успешно импортированы.'});
    } catch (err) {
      M.toast({html: 'Ошибка при импорте. Проверьте файл.'});
    }
  };
  reader.readAsText(file);
}

// ---------- Обновление формы по чекбоксам ----------
function updateRatingForm() {
  categories.forEach(cat => {
    const input = document.getElementById(`rating_${cat}`);
    if (input) input.disabled = !document.getElementById(`cat_${cat}`).checked;
  });
}

// ---------- Графики ----------
let charts = { history: null, radar: null };

function initializeCharts() {
  const ctxHistory = document.getElementById('historyChart').getContext('2d');
  // плагин аннотаций уже глобально зарегистрирован
  charts.history = new Chart(ctxHistory, {
    type: 'line',
    data: { labels: [], datasets: [{ label: 'Общая оценка дня', data: [], borderColor: '#26a69a', backgroundColor: 'rgba(38, 166, 154, 0.2)', fill: true }] },
    options: {
      responsive: true,
      scales: { y: { min: 0, max: 10 } },
      plugins: {
        annotation: {
          annotations: {
            goodZone: {
              type: 'box',
              yMin: 7,
              yMax: 10,
              backgroundColor: 'rgba(76, 175, 80, 0.15)',
              borderWidth: 0
            },
            badZone: {
              type: 'box',
              yMin: 0,
              yMax: 4,
              backgroundColor: 'rgba(244, 67, 54, 0.15)',
              borderWidth: 0
            }
          }
        }
      }
    }
  });

  charts.radar = new Chart(document.getElementById('radarChart'), {
    type: 'radar',
    data: {
      labels: categories.map(cat => categoryLabels[cat]),
      datasets: [{ label: 'Средние оценки', data: [], backgroundColor: 'rgba(38, 166, 154, 0.2)', borderColor: '#26a69a', pointBackgroundColor: '#26a69a' }]
    },
    options: { responsive: true, scales: { r: { min: 0, max: 10 } } }
  });

  updateCharts();
}

function updateCharts() {
  updateChartDisplay();
  updateRadarChart();
}

function updateChartDisplay() {
  const selected = document.getElementById('chartSelector').value;
  let history = JSON.parse(localStorage.getItem('ratingHistory')) || [];

  // Сортируем от старых к новым
  history.sort((a, b) => new Date(a.date) - new Date(b.date));

  // Даты и данные в одинаковом порядке
  const labels = history.map(item => item.date);
  const data = selected === 'overall'
    ? history.map(item => parseFloat(item.overall))
    : history.map(item => item.ratings[selected] || null);

  charts.history.data.labels = labels;
  charts.history.data.datasets[0].data = data;
  charts.history.data.datasets[0].label = categoryLabels[selected];
  charts.history.update();
}

function updateRadarChart() {
  const activeCats = categories.filter(cat => document.getElementById(`cat_${cat}`).checked);
  const history = JSON.parse(localStorage.getItem('ratingHistory')) || [];
  
  const averages = activeCats.map(cat => {
    const vals = history.map(item => item.ratings[cat]).filter(v => v !== null && v !== undefined);
    return vals.length ? vals.reduce((a,b) => a+b, 0) / vals.length : 0;
  });
  
  charts.radar.data.labels = activeCats.map(cat => categoryLabels[cat]);
  charts.radar.data.datasets[0].data = averages;
  charts.radar.update();
}

// ---------- Прогноз (временной ряд) ----------
async function makeForecast() {
  const history = JSON.parse(localStorage.getItem('ratingHistory')) || [];
  if (history.length < 3) {
    M.toast({html: 'Недостаточно данных. Минимум 3 записи.'});
    return;
  }
  
  const windowSize = parseInt(document.getElementById('forecastWindow').value) || 7;
  if (windowSize < 3 || windowSize > 30) {
    M.toast({html: 'Глубина анализа должна быть от 3 до 30 дней.'});
    return;
  }
  
  // Сортируем по возрастанию даты
  const sorted = [...history].sort((a,b) => new Date(a.date) - new Date(b.date));
  // Извлекаем общую оценку
  const overalls = sorted.map(d => parseFloat(d.overall));
  
  // Строим последовательности
  const X = [], y = [];
  for (let i = 0; i <= overalls.length - windowSize - 1; i++) {
    X.push(overalls.slice(i, i + windowSize));
    y.push(overalls[i + windowSize]);
  }
  
  if (X.length < 1) {
    M.toast({html: 'Слишком мало данных для выбранного окна.'});
    return;
  }
  
  // Показываем индикатор загрузки
  document.getElementById('forecastLoading').style.display = 'block';
  document.getElementById('forecastResult').style.display = 'none';
  
  try {
    // Нормализация (min-max)
    const flatX = X.flat();
    const xMin = Math.min(...flatX);
    const xMax = Math.max(...flatX);
    const yMin = Math.min(...y);
    const yMax = Math.max(...y);
    
    const xNorm = X.map(seq => seq.map(v => (v - xMin) / (xMax - xMin || 1)));
    const yNorm = y.map(v => (v - yMin) / (yMax - yMin || 1));
    
    // Модель
    const model = tf.sequential();
    model.add(tf.layers.dense({ units: 16, inputShape: [windowSize], activation: 'relu' }));
    model.add(tf.layers.dense({ units: 8, activation: 'relu' }));
    model.add(tf.layers.dense({ units: 1 }));
    
    model.compile({ optimizer: tf.train.adam(0.001), loss: 'meanSquaredError' });
    
    const xs = tf.tensor2d(xNorm);
    const ys = tf.tensor1d(yNorm);
    
    await model.fit(xs, ys, {
      epochs: 80,
      batchSize: Math.min(4, X.length),
      verbose: 0,
      callbacks: {
        onEpochEnd: (epoch, logs) => {
          if (epoch === 79) console.log('Финальный loss:', logs.loss);
        }
      }
    });
    
    // Прогноз: последнее окно
    const lastWindow = overalls.slice(-windowSize);
    const lastNorm = lastWindow.map(v => (v - xMin) / (xMax - xMin || 1));
    const predTensor = model.predict(tf.tensor2d([lastNorm]));
    let predNorm = (await predTensor.data())[0];
    let predValue = predNorm * (yMax - yMin) + yMin;
    predValue = Math.min(10, Math.max(1, predValue)).toFixed(1);
    
    document.getElementById('forecastText').innerHTML = `Прогноз общей оценки на следующий день: <strong>${predValue}</strong>`;
    document.getElementById('forecastResult').style.display = 'block';
    
    // Очистка
    xs.dispose();
    ys.dispose();
    predTensor.dispose();
    model.dispose();
  } catch (error) {
    console.error(error);
    M.toast({html: 'Ошибка прогнозирования.'});
  } finally {
    document.getElementById('forecastLoading').style.display = 'none';
  }
}