import en from './en.json' with { type: 'json' }
const chinese =
  typeof window === 'undefined'
    ? process.env.LZ12_TEST_LANGUAGE === 'zh'
    : location.search === '?lang=zh' ||
      (!location.search && localStorage.getItem('lz12.language') === 'zh')
export function tr(s) {
  return chinese ? s : (en[s] ?? s)
}
export function label(s) {
  return chinese ? (Object.keys(en).find((k) => en[k] === s) ?? s) : s
}
