/** Keeps provider I/O outside SQLite transactions. All entitlement updates are atomic. */
export function createBillingService(repository,adapter){
 const error=(status,message)=>Object.assign(new Error(message),{status});
 const providerFailure=()=>error(502,'Не удалось подтвердить операцию у Платеги. Повторное списание не запускается.');
 const refresh=async(row,explicitRef)=>{
  if(!row)throw error(404,'Заказ не найден');
  const ref=explicitRef||row.provider_ref;
  if(!ref)throw error(409,'Провайдер ещё не вернул номер транзакции. Нужна сверка.');
  let result;
  try{result=await adapter.inspect(repository.orderForProvider(row),ref);}catch{throw providerFailure();}
  const applied=repository.settle(row.id,ref,result.status,row.revision);
  if(applied.stale)throw error(409,'Статус изменился. Повторите проверку.');
  return repository.publicOrder(applied.row);
 };
 return {
  ready:()=>adapter.readiness().ready,
  async checkout(userId,orgId,plan){
   if(!adapter.readiness().ready)throw error(503,'Приём платежей пока не активирован');
   const reserved=repository.reserve(userId,orgId,plan);
   if(!reserved.created)return repository.publicOrder(reserved.row);
   let result;
   try{result=await adapter.createCheckout(repository.orderForProvider(reserved.row));}
   catch{repository.markUnknown(reserved.row.id);throw providerFailure();}
   return repository.publicOrder(repository.attach(reserved.row.id,result.providerRef,result.redirect));
  },
  async refresh(userId,id){return refresh(repository.owned(userId,id));},
  async callback(headers,ref){
   if(!adapter.callbackAuthorized(headers))throw error(401,'Неавторизованный запрос');
   if(typeof ref!=='string'||!/^[0-9a-f-]{36}$/i.test(ref))throw error(400,'Некорректный номер транзакции');
   const known=repository.byRef(ref);
   if(known)return refresh(known,ref);
   // The callback may precede checkout response or follow an ambiguous timeout.
   // Recover only from a server-to-server response, never trust webhook payload.
   let data;try{data=await adapter.readTransaction(ref);}catch{throw providerFailure();}
   const row=repository.byId(data.orderId);
   if(!row)throw error(404,'Заказ не найден');
   if(row.provider_ref)return refresh(row,ref);
   try{adapter.validateTransaction(repository.orderForProvider(row),data,ref);}catch{throw providerFailure();}
   const applied=repository.settle(row.id,ref,data.status,row.revision);
   if(applied.stale)throw error(409,'Статус изменился. Повторите проверку.');
   return repository.publicOrder(applied.row);
  },
 };
}
