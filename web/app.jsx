import React,{useState,useEffect} from 'react'
import {createRoot} from 'react-dom/client'

const icons=[
 'M20 60V45a30 30 0 0160 0v15 M20 50h13v28H20z M80 50H67v28h13z',
 'M26 12h48v76H26z M50 25a5 5 0 100 10a5 5 0 100-10 M50 44a16 16 0 100 32a16 16 0 100-32',
 'M35 47a16 16 0 10-10 0v32h10z M65 47a16 16 0 1110 0v32H65z'
]
async function request(path, options){
  const r=await fetch('/api/'+path,options)
  if(!r.ok) throw Error('Request failed')
  return r.json()
}
function Shop(){
  const [products,setProducts]=useState([]), [cart,setCart]=useState([])
  const [message,notify]=useState(''), [busy,setBusy]=useState(false)
  useEffect(()=>{request('products').then(setProducts).catch(()=>notify('Catalog unavailable. Reload to retry.'))},[])
  async function checkout(){
    setBusy(true)
    try{
      const o=await request('orders',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({items:cart.map(p=>p.id)})})
      notify('Demo order #'+o.id+' saved · ₹'+o.total+' · No payment taken')
      setCart([])
    }catch{notify('Order unconfirmed. Check the database before retrying.')}
    finally{setBusy(false)}
  }
  return <>
    <header><strong>◉ ShopSphere</strong><small>DEMO STORE / AUDIO</small></header>
    <h1>Welcome to ShopSphere 2.0</h1>
    <section>{products.map(p=><article key={p.id}>
      <svg viewBox="0 0 100 100"><path d={icons[p.id-1]} fill="none" stroke="currentColor" strokeWidth="5" strokeLinejoin="round"/></svg>
      <h3>{p.name}</h3><p>₹{p.price.toLocaleString('en-IN')}</p>
      <button disabled={busy||cart.length>=20} onClick={()=>{notify('');setCart([...cart,p])}}>Add to cart +</button>
    </article>)}</section>
    <footer><strong>Cart ({cart.length}) · ₹{cart.reduce((s,p)=>s+p.price,0)}</strong>
    <button disabled={busy||!cart.length} onClick={()=>setCart(cart.slice(0,-1))}>Undo last</button>
    <button disabled={busy||!cart.length} onClick={checkout}>Place demo order →</button></footer>
    <p role="status">{message}</p>
  </>
}
createRoot(document.getElementById('root')).render(<Shop/>)
