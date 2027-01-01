// Apply the saved palette before the stylesheet loads to avoid a light flash.
;(()=>{
  const key='station.theme'
  const themes=['contrast','purple','pink','dark']
  const root=document.documentElement
  let selector
  function apply(value){
    root.dataset.theme=themes.includes(value)?value:'purple'
    if(selector)selector.value=root.dataset.theme
  }
  try{apply(localStorage.getItem(key))}catch{apply('purple')}
  document.addEventListener('DOMContentLoaded',()=>{
    selector=document.querySelector('#theme')
    if(!selector)return
    selector.value=root.dataset.theme
    selector.onchange=()=>{
      apply(selector.value)
      try{localStorage.setItem(key,root.dataset.theme)}catch{}
    }
  })
  window.addEventListener('storage',event=>{
    if(event.key===key || event.key===null)apply(event.newValue)
  })
})()
