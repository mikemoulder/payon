const w=require('@solana/web3.js');const fs=require('fs');
const [a,b]=JSON.parse(fs.readFileSync(__dirname+'/.run/keys.json')).map(k=>w.Keypair.fromSecretKey(Uint8Array.from(k)));
const A='http://localhost:3010/api/';const post=async(p,d)=>{const x=await fetch(A+p,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(d)});return{s:x.status,...await x.json()}};
const get=async p=>(await fetch(A+p)).json();const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let bad=0;const ok=(n,c,x)=>{if(!c)bad++;console.log(c?'PASS':'FAIL',n,c?'':JSON.stringify(x).slice(0,300))};
const bill=async(amount='1500')=>(await post('bills',{network:'devnet',currency:'NGN',amount,recipient:w.Keypair.generate().publicKey.toBase58(),label:'Shop'}));
const M='4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU';
const build=async(t,k)=>{const x=await post('build',{token:t,wallet:k.publicKey.toBase58(),mint:M});if(!x.transaction)return x;const tx=w.VersionedTransaction.deserialize(Buffer.from(x.transaction,'base64'));return{...x,tx}};
const wire=tx=>Buffer.from(tx.serialize()).toString('base64');const send=(t,k,tx)=>post('submit',{token:t,wallet:k.publicKey.toBase58(),transaction:wire(tx)});
const paid=async t=>{for(let i=0;i<40;i++){const s=await get('bills/'+t);if(s.status==='paid')return s;await sleep(1000)}return get('bills/'+t)};
(async()=>{
 const one=await bill();const o=await post('options',{token:one.token,wallet:a.publicKey.toBase58()});ok('options offer USDC',o.options?.[0]?.symbol==='USDC'&&o.fee.opensSellerAccount,o);
 const p=await build(one.token,a);ok('build',!!p.tx,p);
 ok('unsigned refused',(await send(one.token,a,p.tx)).code==='bad_signature');
 p.tx.sign([a]);
 ok('wrong wallet refused',(await send(one.token,b,p.tx)).code==='bad_signature');
 const other=await bill();ok('signed payment for another bill refused',(await send(other.token,a,p.tx)).code==='wrong_bill');
 const s=await send(one.token,a,p.tx);ok('payment accepted',s.status==='confirming',s);
 const st=await paid(one.token);ok('bill reads paid, exact amount',st.status==='paid'&&st.receipt.usdc===one.bill.usdc&&st.receipt.paidWith.amount===one.bill.usdc,st);
 const again=await send(one.token,a,p.tx);ok('resending the same payment is harmless',again.signature===s.signature,again);
 ok('paid bill cannot be built again',(await build(one.token,b)).code==='paid');
 // two phones race for one bill
 const race=await bill();const [x,y]=await Promise.all([build(race.token,a),build(race.token,b)]);x.tx.sign([a]);y.tx.sign([b]);
 const rs=await Promise.all([send(race.token,a,x.tx),send(race.token,b,y.tx)]);ok('race: exactly one payment goes through',rs.filter(q=>q.signature).length===1,rs);console.log('   loser told:',rs.find(q=>q.error)?.error);
 await paid(race.token);const c=new w.Connection('http://localhost:8999','confirmed');
 const v=await c.getParsedTokenAccountsByOwner(new w.PublicKey(race.bill.recipient),{mint:new w.PublicKey(M)});ok('race: seller credited once',v.value[0].account.data.parsed.info.tokenAmount.amount===race.bill.usdc);
 // a payment altered to underpay, correctly signed and tagged
 const cheat=await bill();const q=await build(cheat.token,a);const msg=w.TransactionMessage.decompile(q.tx.message);const t=msg.instructions.find(i=>i.programId.toBase58().startsWith('Tokenkeg'));t.data.writeBigUInt64LE(1n,1);
 const ct=new w.VersionedTransaction(msg.compileToV0Message());ct.sign([a]);const cr=await send(cheat.token,a,ct);ok('underpayment refused',cr.code==='rehearsal',cr);
 ct.sign([a]);await c.sendRawTransaction(ct.serialize());await sleep(3000);ok('underpayment sent straight to the network does not settle the bill',(await get('bills/'+cheat.token)).status==='open');
 const big=await bill('500000');const n=await build(big.token,a);ok('too little balance explained',n.code==='balance',n);console.log('   message:',n.error);
 const self=await post('bills',{network:'devnet',currency:'EUR',amount:'1',recipient:a.publicKey.toBase58(),label:'Me'});ok('paying yourself refused',(await build(self.token,a)).code==='self');
 console.log(bad?`${bad} FAILED`:'ALL PASSED');process.exitCode=bad?1:0;
})().catch(e=>console.log('ERR',e));
