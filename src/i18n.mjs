import en from './en.json'
export const language = localStorage.getItem('lz12.language')==='zh'?'zh':'en'
document.documentElement.lang=language==='zh'?'zh-CN':'en'
export const translateUI=key=>language==='zh'?key:en[key]??key
export function switchLanguage(next){
 if(next===language)return
 if(!confirm(language==='zh'?'切换语言会刷新页面并断开终端。请先保存草稿，确定继续？':'Switching languages reloads the page and disconnects terminals. Save any drafts before continuing. Switch now?'))return
 localStorage.setItem('lz12.language',next)
 location.reload()
}
