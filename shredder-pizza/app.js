const app = {
  config: null,
  category: 'c1',
  page: 0,
  cart: readCart(),
  installPrompt: null,
};

const $ = (selector) => document.querySelector(selector);
const safe = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const price = (amount) => `${new Intl.NumberFormat('ru-RU').format(amount)} ₽`;
const money = (amount) => price(amount);

async function init() {
  const response = await fetch('config.json');
  if (!response.ok) throw new Error('Не удалось загрузить меню.');
  app.config = await response.json();
  renderCategories();
  renderPage(0);
  renderCart();
  bindEvents();
  registerPwa();
}

function readCart() {
  try {
    return JSON.parse(localStorage.getItem('shredder-pizza-cart') || '{}');
  } catch {
    return {};
  }
}

function currentProducts() {
  if (!app.config) return [];
  return app.config.products.filter((product) => app.category === 'all' || product.cat === app.category);
}

function currentCategory() {
  return app.config.categories.find((category) => category.id === app.category);
}

function renderCategories() {
  const tabs = [{ id: 'all', name: 'Всё меню' }, ...app.config.categories];
  $('#category-tabs').innerHTML = tabs.map((category, index) => `
    <button class="category-tab ${app.category === category.id ? 'active' : ''} category-color-${index % 4}" role="tab" aria-selected="${app.category === category.id}" data-category="${safe(category.id)}" type="button">${safe(category.name)}</button>`).join('');
}

function renderPage(direction = 0) {
  const products = currentProducts();
  const category = currentCategory();
  if (!products.length) return;
  app.page = Math.max(0, Math.min(app.page, products.length - 1));
  const product = products[app.page];
  const page = $('#comic-page');
  const displayCategory = category?.name || 'Меню';
  const tag = product.tags?.includes('хит') ? '<span class="product-tag">Хит</span>' : '';
  const artColor = ['coral', 'lime', 'violet', 'blue', 'gold'][app.page % 5];

  page.className = `comic-page ${direction ? `turn-${direction > 0 ? 'next' : 'previous'}` : ''}`;
  page.innerHTML = `
    <div class="comic-page-inner art-${artColor}">
      <div class="product-heading"><span class="product-chapter">${safe(displayCategory)}</span>${tag}<h2>${safe(product.name)}</h2></div>
      <div class="product-art"><img src="${safe(product.image)}" alt="${safe(product.name)}" draggable="false" fetchpriority="high"></div>
      <div class="product-copy"><p>${safe(product.desc || 'Описание блюда не указано в меню.')}</p></div>
      <div class="product-buy"><strong class="product-price">${price(product.price)}</strong><button class="add-button" data-add="${safe(product.id)}" type="button">Добавить <span aria-hidden="true">+</span></button></div>
    </div>`;

  $('#chapter-name').textContent = displayCategory;
  $('#page-total').textContent = `Блюдо ${app.page + 1} из ${products.length}`;
  $('.progress-track').setAttribute('aria-valuemax', products.length);
  $('.progress-track').setAttribute('aria-valuenow', app.page + 1);
  $('#progress-fill').style.width = `${((app.page + 1) / products.length) * 100}%`;
  $('#page-back').disabled = app.page === 0;
  $('#page-next').disabled = app.page === products.length - 1;
}

function turnPage(direction) {
  const next = app.page + direction;
  if (next < 0 || next >= currentProducts().length) return;
  app.page = next;
  renderPage(direction);
}

function setScreen(id) {
  document.querySelectorAll('.screen').forEach((screen) => {
    const active = screen.id === id;
    screen.hidden = !active;
    screen.classList.toggle('active', active);
  });
  document.querySelectorAll('.nav-item').forEach((item) => item.classList.toggle('active', item.dataset.screen === id));
  window.scrollTo(0, 0);
}

function bindEvents() {
  $('#category-tabs').addEventListener('click', (event) => {
    const tab = event.target.closest('[data-category]');
    if (!tab || tab.dataset.category === app.category) return;
    app.category = tab.dataset.category;
    app.page = 0;
    renderCategories();
    renderPage();
  });

  $('#page-back').addEventListener('click', () => turnPage(-1));
  $('#page-next').addEventListener('click', () => turnPage(1));
  $('#comic-page').addEventListener('click', (event) => {
    const add = event.target.closest('[data-add]');
    if (add) addToCart(add.dataset.add);
  });
  $('#open-cart').addEventListener('click', () => setScreen('cart-screen'));
  document.querySelectorAll('[data-screen]').forEach((button) => button.addEventListener('click', () => setScreen(button.dataset.screen)));
  $('#cart-items').addEventListener('click', (event) => {
    const control = event.target.closest('[data-quantity]');
    if (control) changeQuantity(control.dataset.id, Number(control.dataset.quantity));
  });
  $('#checkout-open').addEventListener('click', () => setScreen('checkout-screen'));
  $('.fulfilment-tabs').addEventListener('click', (event) => {
    const tab = event.target.closest('[data-fulfilment]');
    if (!tab) return;
    const delivery = tab.dataset.fulfilment === 'delivery';
    document.querySelectorAll('.fulfilment').forEach((button) => button.classList.toggle('active', button === tab));
    $('#address-label').hidden = !delivery;
    $('[name="address"]').required = delivery;
    $('#fulfilment-note').textContent = delivery
      ? 'Условия и доступность доставки нужно уточнить у заведения. Это демонстрация оформления.'
      : 'Условия самовывоза нужно уточнить у заведения. Это демонстрация оформления.';
  });
  $('#checkout-form').addEventListener('submit', (event) => {
    event.preventDefault();
    app.cart = {};
    saveCart();
    renderCart();
    event.currentTarget.reset();
    $('#address-label').hidden = true;
    $('[name="address"]').required = false;
    document.querySelectorAll('.fulfilment').forEach((button, index) => button.classList.toggle('active', index === 0));
    setScreen('menu-screen');
    toast('Демо завершено. Заказ не отправлен.');
  });
  $('#install-app').addEventListener('click', installApp);
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    app.installPrompt = event;
  });
  window.addEventListener('appinstalled', () => {
    app.installPrompt = null;
    $('#install-help').hidden = true;
    toast('Приложение установлено');
  });

  let startX = 0;
  $('#comic-page').addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'touch') return;
    startX = event.clientX;
  });
  $('#comic-page').addEventListener('pointerup', (event) => {
    if (event.pointerType === 'touch') return;
    const distance = event.clientX - startX;
    if (Math.abs(distance) > 48) turnPage(distance < 0 ? 1 : -1);
  });
  $('#comic-page').addEventListener('touchstart', (event) => {
    startX = event.changedTouches[0].clientX;
  }, { passive: true });
  $('#comic-page').addEventListener('touchend', (event) => {
    const distance = event.changedTouches[0].clientX - startX;
    if (Math.abs(distance) > 48) turnPage(distance < 0 ? 1 : -1);
  }, { passive: true });
  document.addEventListener('keydown', (event) => {
    if ($('#menu-screen').hidden) return;
    if (event.key === 'ArrowRight') turnPage(1);
    if (event.key === 'ArrowLeft') turnPage(-1);
  });
}

function addToCart(id) {
  changeQuantity(id, 1);
  toast('Добавлено в корзину');
}

function changeQuantity(id, change) {
  app.cart[id] = (app.cart[id] || 0) + change;
  if (app.cart[id] <= 0) delete app.cart[id];
  saveCart();
  renderCart();
}

function saveCart() {
  localStorage.setItem('shredder-pizza-cart', JSON.stringify(app.cart));
}

function renderCart() {
  const products = app.config.products.filter((product) => app.cart[product.id] > 0);
  const count = products.reduce((sum, product) => sum + app.cart[product.id], 0);
  const total = products.reduce((sum, product) => sum + product.price * app.cart[product.id], 0);
  $('#header-count').textContent = count;
  $('#nav-count').textContent = count || '';
  $('#empty-cart').hidden = products.length > 0;
  $('#cart-items').hidden = products.length === 0;
  $('#cart-bottom').hidden = products.length === 0;
  $('#cart-items').innerHTML = products.map((product) => `
    <article class="cart-row">
      <img src="${safe(product.image)}" alt="${safe(product.name)}">
      <div class="cart-product"><h2>${safe(product.name)}</h2><span>${money(product.price)} за шт.</span><strong>${money(product.price * app.cart[product.id])}</strong></div>
      <div class="quantity" aria-label="Количество ${safe(product.name)}">
        <button data-id="${safe(product.id)}" data-quantity="-1" aria-label="Уменьшить количество" type="button">−</button>
        <span>${app.cart[product.id]}</span>
        <button data-id="${safe(product.id)}" data-quantity="1" aria-label="Увеличить количество" type="button">+</button>
      </div>
    </article>`).join('');
  $('#cart-total').textContent = price(total);
}

async function installApp() {
  if (app.installPrompt) {
    await app.installPrompt.prompt();
    await app.installPrompt.userChoice;
    app.installPrompt = null;
    return;
  }
  $('#install-help').hidden = !$('#install-help').hidden;
}

function registerPwa() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch((error) => console.warn('Service worker registration failed', error));
}

let toastTimer;
function toast(message) {
  $('#toast').textContent = message;
  $('#toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('#toast').classList.remove('show'), 1700);
}

init().catch((error) => {
  console.error(error);
  $('#comic-page').innerHTML = '<div class="load-error">Не удалось загрузить меню. Обнови страницу.</div>';
});
