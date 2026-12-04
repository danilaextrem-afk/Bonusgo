/** Currency evidence from uploaded statements. No inference from organization country or currency symbols in untyped columns. */
export function parseCurrencyCode(value){
 const v=String(value??'').trim().normalize('NFKC').toLocaleUpperCase('ru-RU').replace(/[\s._-]+/g,'');
 if(['RUB','RUR','643','РУБ','₽','РОССИЙСКИЙРУБЛЬ','РОССИЙСКИЕРУБЛИ'].includes(v))return 'RUB';
 if(['BYN','933','БЕЛРУБ','БЕЛОРУССКИЙРУБЛЬ','БЕЛОРУССКИЕРУБЛИ','BR','БЫН'].includes(v))return 'BYN';
 return null;
}
const headerKey=s=>String(s??'').toLocaleLowerCase('ru-RU').replace(/ё/g,'е').replace(/[^a-zа-я0-9]/g,'');
export function currencyColumnIndex(headers){
 const variants=new Set(['валюта','валютаоперации','валютаплатежа','кодвалюты','currency','currencycode','ccy']);
 return headers.findIndex(h=>variants.has(headerKey(h)));
}
