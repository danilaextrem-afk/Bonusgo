/** Optional provider check. Reads balance status only, never creates a payment. */
export async function checkPlategaAuthorization(env=process.env, request=fetch) {
  if(env.SELLERGUARD_PROVIDER_CHECK_ON_START!=='true') return null;
  const merchant=env.PLATEGA_MERCHANT_ID;
  const secret=env.PLATEGA_SECRET;
  if(!merchant || !secret) return 'credentials-missing';
  try {
    const response=await request('https://api.eu.payplatform.cc/balance/all',{
      method:'GET',headers:{accept:'application/json','X-MerchantId':merchant,'X-Secret':secret},
      redirect:'error',signal:AbortSignal.timeout(8000)
    });
    const status='HTTP '+response.status;
    try { await response.body?.cancel(); } catch {}
    return status;
  } catch { return 'network-error'; }
}
