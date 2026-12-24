import React from 'react'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {act, cleanup, fireEvent, render, screen, within} from '@testing-library/react'
import {Shop} from '../../web/app.jsx'

const products = [
  {id: 1, name: 'Studio headphones', price: 3499},
  {id: 2, name: 'Pocket speaker', price: 1299},
  {id: 3, name: 'Wireless earbuds', price: 1999},
  {id: 4, name: 'Sample audio', price: 100}
]
const response = (data, ok = true) => ({ok, json: async () => data})
let fetchMock

beforeEach(() => {
  fetchMock = vi.fn(async path => path === '/api/products'
    ? response(products)
    : response({id: 42, total: 4798}))
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const button = name => screen.getByRole('button', {name, exact: true})
const click = name => fireEvent.click(button(name))
const catalog = async () => {
  render(<Shop/>)
  await screen.findByText('Studio headphones', {selector: 'h3'})
}
const count = () => screen.getByRole('link', {name: /^Bag /}).textContent
const total = () => within(screen.getByRole('complementary', {name: 'Order summary'})).getByText('Total').parentElement.textContent

describe('ShopSphere storefront', () => {
  it('loads products, supports categories and search, and handles no matches', async () => {
    await catalog()
    expect(screen.getAllByRole('article')).toHaveLength(4)
    expect(screen.getByText('Sample audio', {selector: 'h3'})).toBeTruthy()
    click('Speakers')
    expect(screen.getAllByRole('article')).toHaveLength(1)
    expect(screen.getByText('Pocket speaker', {selector: 'h3'})).toBeTruthy()
    click('All audio')
    fireEvent.change(screen.getByRole('searchbox'), {target: {value: '  WIRELESS  '}})
    expect(screen.getAllByRole('article')).toHaveLength(1)
    fireEvent.change(screen.getByRole('searchbox'), {target: {value: 'unavailable product'}})
    expect(screen.getByText('No matching products. Try another search or category.')).toBeTruthy()
    click('Clear filters')
    expect(screen.getAllByRole('article')).toHaveLength(4)
    expect(screen.getByRole('searchbox').value).toBe('')
  })

  it('sorts by price and restores featured order', async () => {
    await catalog()
    const sort = screen.getByRole('combobox', {name: 'Sort by'})
    const names = () => screen.getAllByRole('article').map(card => within(card).getByRole('heading').textContent)
    fireEvent.change(sort, {target: {value: 'price-low'}})
    expect(names()).toEqual(['Sample audio', 'Pocket speaker', 'Wireless earbuds', 'Studio headphones'])
    fireEvent.change(sort, {target: {value: 'price-high'}})
    expect(names()).toEqual(['Studio headphones', 'Wireless earbuds', 'Pocket speaker', 'Sample audio'])
    fireEvent.change(sort, {target: {value: 'featured'}})
    expect(names()).toEqual(products.map(product => product.name))
  })

  it('shows loading and retries a failed catalog request', async () => {
    let resolveCatalog
    fetchMock.mockImplementationOnce(() => new Promise(resolve => {resolveCatalog = resolve}))
    render(<Shop/>)
    expect(screen.getByText('Loading the collection…')).toBeTruthy()
    await act(async () => resolveCatalog(response({}, false)))
    expect(screen.getByRole('alert').textContent).toContain('catalog is unavailable')
    click('Try again')
    await screen.findByText('Studio headphones', {selector: 'h3'})
  })

  it('adds items, increments and decrements quantities, submits exact order payload', async () => {
    await catalog()
    expect(button('Place demo order').disabled).toBe(true)
    click('Add Studio headphones to bag')
    click('Add Pocket speaker to bag')
    click('Add one Pocket speaker')
    expect(count()).toBe('Bag 3')
    click('Remove one Pocket speaker')
    expect(total()).toContain('₹4,798')
    click('Place demo order')
    await screen.findByText('Demo order #42 saved for ₹4,798. No payment taken.')
    expect(fetchMock).toHaveBeenCalledWith('/api/orders', {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({items: [1, 2]})
    })
    expect(count()).toBe('Bag 0')
    expect(screen.getByText('Your bag is empty.')).toBeTruthy()
  })

  it('removes the last item and enforces the 20-item maximum', async () => {
    await catalog()
    click('Add Studio headphones to bag')
    click('Remove one Studio headphones')
    expect(count()).toBe('Bag 0')
    for (let index = 0; index < 20; index += 1) click('Add Wireless earbuds to bag')
    expect(count()).toBe('Bag 20')
    expect(screen.getByText('Maximum 20 items per order.')).toBeTruthy()
    expect(button('Add Wireless earbuds to bag').disabled).toBe(true)
    expect(button('Add one Wireless earbuds').disabled).toBe(true)
    click('Remove one Wireless earbuds')
    expect(count()).toBe('Bag 19')
    expect(button('Add Wireless earbuds to bag').disabled).toBe(false)
  })

  it('disables checkout controls during submission and retains cart on failure', async () => {
    await catalog()
    click('Add Studio headphones to bag')
    let resolveOrder
    fetchMock.mockImplementationOnce(() => new Promise(resolve => {resolveOrder = resolve}))
    click('Place demo order')
    expect(button('Saving your order…').disabled).toBe(true)
    expect(button('Add one Studio headphones').disabled).toBe(true)
    expect(button('Remove one Studio headphones').disabled).toBe(true)
    await act(async () => resolveOrder(response({}, false)))
    expect(screen.getByText('Order unconfirmed. Check the database before retrying.')).toBeTruthy()
    expect(count()).toBe('Bag 1')
    expect(button('Place demo order').disabled).toBe(false)
  })

  it('clears the add notification after three seconds', async () => {
    await catalog()
    vi.useFakeTimers()
    click('Add Pocket speaker to bag')
    expect(screen.getByText('Pocket speaker added to your bag.')).toBeTruthy()
    act(() => vi.advanceTimersByTime(3001))
    expect(screen.queryByText('Pocket speaker added to your bag.')).toBeNull()
  })
})
