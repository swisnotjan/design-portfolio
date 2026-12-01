function getPortfolioLanguage(url) {
  var language = url.searchParams.get('lang');
  if (language === 'ru' || language === 'en') return language;

  try { language = localStorage.getItem('portfolio-language'); } catch (error) {}
  if (language === 'ru' || language === 'en') return language;

  var preferred = (navigator.languages || []).concat(navigator.language);
  return preferred.map(function (locale) {
    return (locale || '').toLowerCase().split('-')[0];
  }).find(function (locale) { return locale === 'ru' || locale === 'en'; }) || 'en';
}
