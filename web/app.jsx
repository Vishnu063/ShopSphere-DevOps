import React, {useEffect, useRef, useState} from 'react'
import {createRoot} from 'react-dom/client'

const details = {
  1: {category: 'Headphones', image: 'headphones', description: 'Over-ear listening for your desk, commute and downtime.'},
  2: {category: 'Speakers', image: 'speaker', description: 'A compact speaker for music wherever the day takes you.'},
  3: {category: 'Earbuds', image: 'earbuds', description: 'A pocket-friendly pair for listening on the move.'}
}
const categories = ['All audio', 'Headphones', 'Speakers', 'Earbuds']
const money = amount => new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', maximumFractionDigits: 0
}).format(amount)
const cartLimit = 20

async function request(path, options) {
  const response = await fetch('/api/' + path, options)
  if (!response.ok) throw new Error('Request failed')
  return response.json()
}

function ProductCard({product, onAdd, disabled}) {
  const detail = details[product.id]
  return <article className="product-card">
    <div className="product-photo">
      {detail
        ? <img src={'/assets/' + detail.image + '.webp'} alt={product.name} loading="lazy" width="512" height="712"/>
        : <div className="image-placeholder">Audio</div>}
    </div>
    <div className="product-body">
      <p className="product-category">{detail?.category || 'Audio'}</p>
      <h3>{product.name}</h3>
      {detail && <p className="product-description">{detail.description}</p>}
      <div className="product-bottom">
        <strong className="price">{money(product.price)}</strong>
        <button type="button" className="button add-button" disabled={disabled}
          aria-label={'Add ' + product.name + ' to bag'} onClick={() => onAdd(product)}>Add to bag <span aria-hidden="true">+</span></button>
      </div>
    </div>
  </article>
}

export function Shop() {
  const [products, setProducts] = useState([])
  const [catalogState, setCatalogState] = useState('loading')
  const [category, setCategory] = useState(categories[0])
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState('featured')
  const [cart, setCart] = useState([])
  const [notice, setNotice] = useState('')
  const [orderNotice, setOrderNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const submitting = useRef(false)

  async function loadCatalog() {
    setCatalogState('loading')
    try {
      const data = await request('products')
      setProducts(data)
      setCatalogState('ready')
    } catch {
      setCatalogState('error')
    }
  }
  useEffect(() => { void loadCatalog() }, [])
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 3000)
    return () => clearTimeout(timer)
  }, [notice])

  const count = cart.reduce((n, line) => n + line.quantity, 0)
  const total = cart.reduce((n, line) => n + line.product.price * line.quantity, 0)
  const visible = products.filter(product => {
    const matchesCategory = category === categories[0] || details[product.id]?.category === category
    const matchesQuery = product.name.toLowerCase().includes(query.trim().toLowerCase())
    return matchesCategory && matchesQuery
  })

  if (sort === 'price-low') visible.sort((a, b) => a.price - b.price)
  if (sort === 'price-high') visible.sort((a, b) => b.price - a.price)

  function resetFilters() {
    setCategory(categories[0])
    setQuery('')
    setSort('featured')
  }

  function addProduct(product) {
    if (busy || count >= cartLimit) return
    setCart(current => {
      if (current.reduce((n, line) => n + line.quantity, 0) >= cartLimit) return current
      if (current.some(line => line.product.id === product.id)) {
        return current.map(line => line.product.id === product.id ? {...line, quantity: line.quantity + 1} : line)
      }
      return [...current, {product, quantity: 1}]
    })
    setNotice(product.name + ' added to your bag.')
    setOrderNotice('')
  }

  function removeOne(id) {
    if (busy) return
    setCart(current => current.map(line => line.product.id === id ? {...line, quantity: line.quantity - 1} : line)
      .filter(line => line.quantity > 0))
    setOrderNotice('')
  }

  async function checkout() {
    if (submitting.current || !count) return
    submitting.current = true
    setBusy(true)
    setOrderNotice('')
    try {
      const items = cart.flatMap(line => Array(line.quantity).fill(line.product.id))
      const order = await request('orders', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({items})
      })
      setCart([])
      setNotice('')
      setOrderNotice('Demo order #' + order.id + ' saved for ' + money(order.total) + '. No payment taken.')
    } catch {
      setOrderNotice('Order unconfirmed. Check the database before retrying.')
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  return <>
    <a className="skip-link" href="#collection">Skip to collection</a>
    <header className="site-header">
      <div className="header-inner">
        <a className="brand" href="#top" aria-label="ShopSphere home">
          <span className="brand-icon" aria-hidden="true"><i/><i/><i/></span>
          <span>ShopSphere<span className="brand-period">.</span></span>
        </a>
        <nav aria-label="Main navigation">
          <a className="nav-link" href="#collection">Collection</a>
          <a className="bag-link" href="#shopping-bag">Bag <span>{count}</span></a>
        </nav>
      </div>
    </header>
    <main id="top" className="shell">
      <section className="hero" aria-labelledby="hero-heading">
        <div className="hero-copy">
          <p className="eyebrow hero-label"><span aria-hidden="true"/> The ShopSphere audio collection</p>
          <h1 id="hero-heading">Life sounds<br/>better <em>here.</em></h1>
          <p>Your soundtrack starts here. Explore headphones, speakers and earbuds for every way you listen.</p>
          <a className="button hero-button" href="#collection">Shop the collection <span aria-hidden="true">→</span></a>
        </div>
        <div className="hero-art">
          <img src="/assets/audio-collection.webp" alt="Black headphones, a compact speaker and cream wireless earbuds" width="1200" height="800" fetchPriority="high"/>
        </div>
      </section>

      <section id="collection" className="collection" aria-labelledby="collection-heading">
        <div className="section-heading">
          <div><h2 id="collection-heading">Find your sound.</h2></div>
          <div className="catalog-controls">
            <label className="search"><span>Search products</span><input type="search" placeholder="Search audio…" value={query} onChange={e => setQuery(e.target.value)}/></label>
            <label className="sort"><span>Sort by</span><select value={sort} onChange={e => setSort(e.target.value)}>
              <option value="featured">Featured</option>
              <option value="price-low">Price: low to high</option>
              <option value="price-high">Price: high to low</option>
            </select></label>
          </div>
        </div>
        <div className="filter-row">
          <div className="filters" aria-label="Filter products">
            {categories.map(value => <button type="button" key={value} className={category === value ? 'filter active' : 'filter'}
              aria-pressed={category === value} onClick={() => setCategory(value)}>{value}</button>)}
          </div>
          {catalogState === 'ready' && <span className="result-count" aria-live="polite">{visible.length} {visible.length === 1 ? 'product' : 'products'}</span>}
        </div>
        <p className={notice ? 'bag-toast' : 'visually-hidden'} role="status">{notice}</p>
        {catalogState === 'loading' && <p className="empty-state" role="status">Loading the collection…</p>}
        {catalogState === 'error' && <div className="empty-state" role="alert">The catalog is unavailable. <button type="button" onClick={() => { void loadCatalog() }} className="button">Try again</button></div>}
        {catalogState === 'ready' && (visible.length
          ? <div className="product-grid">{visible.map(product => <ProductCard key={product.id} product={product} onAdd={addProduct} disabled={busy || count >= cartLimit}/>)}</div>
          : <div className="empty-state"><p>No matching products. Try another search or category.</p><button className="button" type="button" onClick={resetFilters}>Clear filters</button></div>)}
      </section>

      <section id="shopping-bag" className="bag-section" aria-labelledby="bag-heading">
        <div className="bag-heading">
          <div><h2 id="bag-heading">Your shopping bag.</h2><p className="section-subtitle">Review your selection before placing a demo order.</p></div>
          <span className="result-count">{count} {count === 1 ? 'item' : 'items'}</span>
        </div>
        <div className="bag-layout">
          <div className="bag-items">
            {!cart.length && <div className="bag-empty"><h3>Your bag is empty.</h3><p>Choose something from the collection to get started.</p><a href="#collection">Continue shopping <span aria-hidden="true">→</span></a></div>}
            {cart.map(({product, quantity}) => <div className="bag-item" key={product.id}>
              {details[product.id] && <img src={'/assets/' + details[product.id].image + '.webp'} alt="" width="70" height="76" loading="lazy"/>}
              <div className="line-info"><h3>{product.name}</h3><p>{money(product.price)} each</p></div>
              <div className="quantity">
                <button type="button" aria-label={'Remove one ' + product.name} disabled={busy} onClick={() => removeOne(product.id)}>−</button>
                <span aria-label="Quantity">{quantity}</span>
                <button type="button" aria-label={'Add one ' + product.name} disabled={busy || count >= cartLimit} onClick={() => addProduct(product)}>+</button>
              </div>
              <strong className="line-total">{money(product.price * quantity)}</strong>
            </div>)}
          </div>
          <aside className="order-summary" aria-label="Order summary">
            <h3>Order summary</h3>
            <div className="total-row"><span>Subtotal</span><span>{money(total)}</span></div>
            <div className="total-row final-total"><strong>Total</strong><strong>{money(total)}</strong></div>
            <button type="button" className="button checkout-button" onClick={() => { void checkout() }} disabled={busy || !count}>{busy ? 'Saving your order…' : 'Place demo order'} <span aria-hidden="true">→</span></button>
            <p className="demo-note">Demo checkout. No payment or delivery details required.</p>
            {count >= cartLimit && <p className="demo-note" role="status">Maximum 20 items per order.</p>}
            <p className={orderNotice.startsWith('Demo order') ? 'order-status success' : 'order-status'} role="status">{orderNotice}</p>
          </aside>
        </div>
      </section>
    </main>
    <footer className="site-footer"><div className="footer-inner"><a className="brand" href="#top">ShopSphere<span className="brand-period">.</span></a><span>Audio store · Demo project</span><a href="#top">Back to top ↑</a></div></footer>
  </>
}

const container = document.getElementById('root')
if (container) createRoot(container).render(<Shop/>)
