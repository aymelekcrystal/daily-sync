// Plain yes / no options. One that adds a condition ("Yes, with sponsorship", "Yes, at my own expense") is not plain.
// ("Yes - I am located in the USA" only restates it and is taken)
const QUALIFIER = String.raw`\b(but|with|if|only|except|unless|sponsor\w*|visa|expense|cost|own|not|require\w*|need\w*|pending|later|soon|after|once|willing|interested|open to|relocat\w*|however|depend\w*|partial\w*|some|limited|future)\b`;
export const YES_OPTS = [/^(yes|y|true)$/, new RegExp(String.raw`^yes\b(?!.*${QUALIFIER})`)];
export const NO_OPTS = [/^(no|n|false)$/, new RegExp(String.raw`^no\b(?!.*${QUALIFIER.replace("|not|", "|")})`)];
