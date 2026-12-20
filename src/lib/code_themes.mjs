// Code colors for the manuals, one theme for each site theme. They use the same few tones
// as the callouts in pro.css: red for keywords, amber for strings, numbers and
// constants, slate blue for names, and gray for comments. Everything else is plain ink.
const theme = (name, type, c) => ({
  name,
  type,
  colors: { 'editor.background': c.background, 'editor.foreground': c.ink },
  settings: [
    { settings: { background: c.background, foreground: c.ink } },
    { scope: ['comment', 'punctuation.definition.comment'], settings: { foreground: c.comment, fontStyle: 'italic' } },
    { scope: ['keyword', 'storage', 'keyword.operator.word', 'variable.language', 'entity.name.tag.css', 'markup.deleted', 'invalid'], settings: { foreground: c.keyword } },
    { scope: ['string', 'markup.inserted', 'markup.inline.raw', 'constant.other.symbol', 'string.regexp'], settings: { foreground: c.string } },
    { scope: ['constant.numeric', 'constant.language', 'constant.character', 'constant.other.option', 'support.constant', 'variable.parameter.option'], settings: { foreground: c.number } },
    { scope: ['entity.name', 'entity.other.attribute-name', 'support.function', 'support.class', 'support.type', 'meta.function-call entity.name.function', 'markup.heading', 'markup.underline.link'], settings: { foreground: c.name } },
    { scope: ['keyword.operator', 'punctuation', 'string.unquoted.argument', 'string.unquoted.plain'], settings: { foreground: c.ink } },
    { scope: ['markup.bold'], settings: { fontStyle: 'bold' } },
    { scope: ['markup.italic'], settings: { fontStyle: 'italic' } },
  ],
});

export const CODE_THEMES = [
  theme('pfm-dark', 'dark', { background: '#141d2e', ink: '#d9d2c7', comment: '#9a9186', keyword: '#f08a80', string: '#e5ac5c', number: '#e5ac5c', name: '#a5c3de' }),
  theme('pfm-light', 'light', { background: '#f8f6f2', ink: '#16202b', comment: '#5f6973', keyword: '#9b1c1c', string: '#85490a', number: '#85490a', name: '#2f5474' }),
];
