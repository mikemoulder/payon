const w=require('@solana/web3.js');const fs=require('fs');
const U=new w.PublicKey('4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU'),T=new w.PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'),A=new w.PublicKey('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL');
const ata=o=>w.PublicKey.findProgramAddressSync([o.toBuffer(),T.toBuffer(),U.toBuffer()],A)[0];
const put=(f,k,d,owner,l)=>fs.writeFileSync(f,JSON.stringify({pubkey:k.toBase58(),account:{lamports:l,data:[d.toString('base64'),'base64'],owner,executable:false,rentEpoch:0,space:d.length}}));
const mint=Buffer.alloc(82);mint.writeBigUInt64LE(1000000000n,36);mint[44]=6;mint[45]=1;put('mint.json',U,mint,T.toBase58(),1461600);
const p=[w.Keypair.generate(),w.Keypair.generate()];p.forEach((k,i)=>{const d=Buffer.alloc(165);U.toBuffer().copy(d,0);k.publicKey.toBuffer().copy(d,32);d.writeBigUInt64LE(100000000n,64);d[108]=1;put(`tok${i}.json`,ata(k.publicKey),d,T.toBase58(),2039280);put(`sol${i}.json`,k.publicKey,Buffer.alloc(0),'11111111111111111111111111111111',1000000000);});
fs.writeFileSync('keys.json',JSON.stringify(p.map(k=>[...k.secretKey])));
console.log(['mint','tok0','tok1','sol0','sol1'].map(f=>`--account ${JSON.parse(fs.readFileSync(f+'.json')).pubkey} ${f}.json`).join(' '));
