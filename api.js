const BASE_URL = 'https://dummyjson.com';

async function request(url, options) {
  const response = await fetch(BASE_URL + url, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || `Ошибка ${response.status}`);
  return data;
}

export async function getCategories() {
  return await request('/products/category-list');
}

export async function getCatalog(page, category, sort) {
  const params = new URLSearchParams({ limit: '12', skip: String((page - 1) * 12) });
  if (sort) {
    const [sortBy, order] = sort.split('-');
    params.set('sortBy', sortBy);
    params.set('order', order);
  }
  const path = category ? `/products/category/${encodeURIComponent(category)}` : '/products';
  return await request(`${path}?${params}`);
}

export function searchProductsThen(query) {
  return request(`/products/search?q=${encodeURIComponent(query)}&limit=0`)
    .then(data => data.products);
}

export async function getProduct(id) {
  return await request(`/products/${encodeURIComponent(id)}`);
}

export async function getSimilar(category, id) {
  const data = await request(`/products/category/${encodeURIComponent(category)}?limit=0`);
  return data.products.filter(product => product.id !== id).slice(0, 4);
}

function orderOptions(products) {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId: 1, products })
  };
}

export function createOrderThen(products) {
  return request('/carts/add', orderOptions(products)).then(data => data);
}

export async function createOrderAsync(products) {
  return await request('/carts/add', orderOptions(products));
}
