import {
  getCategories, getCatalog, searchProductsThen, getProduct, getSimilar,
  createOrderThen, createOrderAsync
} from './api.js';

const $ = selector => document.querySelector(selector);
const search = $('#search');
const category = $('#category');
const sort = $('#sort');
const productDialog = $('#product-dialog');
const cartDialog = $('#cart-dialog');
const PAGE_SIZE = 12;
let page = 1;
let pages = 1;
let catalogVersion = 0;
let detailVersion = 0;
let cartVersion = 0;
let searchTimer;
let ordering = false;

function readCart() {
  try {
    const saved = JSON.parse(localStorage.getItem('shop-cart') || '[]');
    return Array.isArray(saved) ? saved.filter(item => Number.isInteger(item.id) && item.id > 0 && Number.isInteger(item.quantity) && item.quantity > 0)
      .map(({ id, quantity }) => ({ id, quantity })) : [];
  } catch {
    return [];
  }
}

let cart = readCart();

function saveCart() {
  localStorage.setItem('shop-cart', JSON.stringify(cart));
  $('#cart-count').textContent = cart.reduce((sum, item) => sum + item.quantity, 0);
}

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function button(text, action) {
  const node = element('button', text);
  node.type = 'button';
  node.addEventListener('click', event => {
    event.stopPropagation();
    action();
  });
  return node;
}

function price(value) {
  return new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'USD' }).format(value);
}

function addToCart(id) {
  if (ordering) return;
  const item = cart.find(entry => entry.id === id);
  if (item) item.quantity++;
  else cart.push({ id, quantity: 1 });
  saveCart();
  $('#order-result').textContent = 'Товар добавлен в корзину.';
  if (cartDialog.open) renderCart();
}

function makeCard(product) {
  const card = element('article', undefined, 'card');
  const img = element('img');
  img.src = product.thumbnail;
  img.alt = product.title;
  img.loading = 'lazy';
  card.append(img, element('h3', product.title), element('p', price(product.price)),
    element('p', `Рейтинг: ${product.rating}`),
    button('Подробнее', () => openProduct(product.id)),
    button('В корзину', () => addToCart(product.id)));
  card.addEventListener('click', () => openProduct(product.id));
  return card;
}

function showProducts(container, products) {
  container.replaceChildren(...products.map(makeCard));
}

function updatePagination(total) {
  pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  $('#page-label').textContent = `Страница ${page} из ${pages}`;
  $('#prev').disabled = page <= 1;
  $('#next').disabled = page >= pages;
}

function catalogLoading() {
  $('#catalog-status').textContent = 'Загрузка…';
  $('#products').replaceChildren();
  $('#prev').disabled = true;
  $('#next').disabled = true;
}

function displayCatalog(products, total) {
  showProducts($('#products'), products);
  $('#catalog-status').textContent = products.length ? '' : 'Ничего не найдено';
  updatePagination(total);
}

async function loadCatalog(version) {
  try {
    const data = await getCatalog(page, category.value, sort.value);
    if (version !== catalogVersion) return;
    displayCatalog(data.products, data.total);
  } catch (error) {
    if (version === catalogVersion) $('#catalog-status').textContent = `Ошибка: ${error.message}`;
  }
}

function loadSearch(version, query) {
  searchProductsThen(query).then(products => {
    if (version !== catalogVersion) return;
    let filtered = products.filter(product => !category.value || product.category === category.value);
    if (sort.value) {
      const [field, order] = sort.value.split('-');
      filtered.sort((a, b) => (a[field] - b[field]) * (order === 'asc' ? 1 : -1));
    }
    const total = filtered.length;
    filtered = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
    displayCatalog(filtered, total);
  }).catch(error => {
    if (version === catalogVersion) $('#catalog-status').textContent = `Ошибка: ${error.message}`;
  });
}

function refreshCatalog(delay = false) {
  const version = ++catalogVersion;
  clearTimeout(searchTimer);
  const query = search.value.trim();
  catalogLoading();
  if (!query) loadCatalog(version);
  else if (delay) searchTimer = setTimeout(() => loadSearch(version, query), 500);
  else loadSearch(version, query);
}

async function loadCategories() {
  category.disabled = true;
  try {
    const categories = await getCategories();
    for (const slug of categories) {
      const option = element('option', slug);
      option.value = slug;
      category.append(option);
    }
  } catch (error) {
    $('#category-status').textContent = `Ошибка загрузки категорий: ${error.message}`;
  } finally {
    category.disabled = false;
  }
}

async function openProduct(id) {
  const version = ++detailVersion;
  $('#product-detail').textContent = 'Загрузка товара…';
  $('#similar-status').textContent = '';
  $('#similar').replaceChildren();
  if (!productDialog.open) productDialog.showModal();
  try {
    const product = await getProduct(id);
    if (version !== detailVersion) return;
    const img = element('img', undefined, 'detail-image');
    img.src = product.thumbnail;
    img.alt = product.title;
    const reviews = element('div');
    reviews.append(element('h3', 'Отзывы'));
    if (!product.reviews?.length) reviews.append(element('p', 'Отзывов пока нет.'));
    else for (const review of product.reviews) {
      reviews.append(element('p', `${review.reviewerName}: ${review.rating}/5 — ${review.comment}`));
    }
    $('#product-detail').replaceChildren(img, element('h2', product.title),
      element('p', product.description), element('p', price(product.price)),
      button('В корзину', () => addToCart(product.id)), reviews);
    $('#similar-status').textContent = 'Загрузка похожих товаров…';
    try {
      const similar = await getSimilar(product.category, product.id);
      if (version !== detailVersion) return;
      showProducts($('#similar'), similar);
      $('#similar-status').textContent = similar.length ? '' : 'Похожих товаров нет.';
    } catch (error) {
      if (version === detailVersion) $('#similar-status').textContent = `Ошибка: ${error.message}`;
    }
  } catch (error) {
    if (version === detailVersion) $('#product-detail').textContent = `Ошибка: ${error.message}`;
  }
}

function changeQuantity(id, delta) {
  if (ordering) return;
  const item = cart.find(entry => entry.id === id);
  if (!item) return;
  item.quantity += delta;
  cart = cart.filter(entry => entry.quantity > 0);
  saveCart();
  renderCart();
}

function removeItem(id) {
  if (ordering) return;
  cart = cart.filter(item => item.id !== id);
  saveCart();
  renderCart();
}

async function renderCart() {
  const version = ++cartVersion;
  $('#cart-items').replaceChildren();
  $('#cart-total').textContent = '';
  $('#checkout').disabled = true;
  if (!cart.length) {
    $('#cart-status').textContent = 'Корзина пуста.';
    $('#cart-total').textContent = 'Итого: ' + price(0);
    return;
  }
  $('#cart-status').textContent = 'Загрузка корзины…';
  try {
    const items = cart.map(item => ({ ...item }));
    const products = await Promise.all(items.map(item => getProduct(item.id)));
    if (version !== cartVersion) return;
    let total = 0;
    items.forEach((item, index) => {
      const product = products[index];
      total += product.price * item.quantity;
      const row = element('div', undefined, 'cart-row');
      row.append(element('span', `${product.title} · ${price(product.price)}`),
        button('−', () => changeQuantity(item.id, -1)), element('span', String(item.quantity)),
        button('+', () => changeQuantity(item.id, 1)), button('Удалить', () => removeItem(item.id)));
      $('#cart-items').append(row);
    });
    $('#cart-status').textContent = '';
    $('#cart-total').textContent = `Итого: ${price(total)}`;
    $('#checkout').disabled = ordering;
  } catch (error) {
    if (version === cartVersion) $('#cart-status').textContent = `Ошибка: ${error.message}`;
  }
}

async function checkout() {
  if (ordering || !cart.length) return;
  ordering = true;
  $('#checkout').disabled = true;
  $('#cart-status').textContent = 'Отправка заказа…';
  const items = cart.map(item => ({ ...item }));
  try {
    const createOrder = $('#order-method').value === 'then' ? createOrderThen : createOrderAsync;
    const order = await createOrder(items);
    const message = `Заказ №${order.id}. Сумма со скидкой: ${price(order.discountedTotal)}.`;
    cart = [];
    saveCart();
    await renderCart();
    $('#cart-status').textContent = message;
    $('#order-result').textContent = message;
  } catch (error) {
    $('#cart-status').textContent = `Ошибка заказа: ${error.message}`;
  } finally {
    ordering = false;
    $('#checkout').disabled = !cart.length;
  }
}

search.addEventListener('input', () => { page = 1; refreshCatalog(true); });
for (const control of [category, sort]) {
  control.addEventListener('change', () => { page = 1; refreshCatalog(); });
}
$('#prev').addEventListener('click', () => { if (page > 1) { page--; refreshCatalog(); } });
$('#next').addEventListener('click', () => { if (page < pages) { page++; refreshCatalog(); } });
$('#open-cart').addEventListener('click', () => { cartDialog.showModal(); renderCart(); });
$('#checkout').addEventListener('click', checkout);
document.querySelectorAll('[data-close]').forEach(node => {
  node.addEventListener('click', () => {
    if (node.dataset.close === 'cart-dialog' && ordering) return;
    document.getElementById(node.dataset.close).close();
  });
});
productDialog.addEventListener('close', () => { detailVersion++; });
cartDialog.addEventListener('cancel', event => { if (ordering) event.preventDefault(); });
saveCart();
loadCategories();
refreshCatalog();
