node -e "const c=require('node:crypto'),f=require('node:fs');const p=c.generateKeyPairSync('ed25519',{publicKeyEncoding:{type:'spki',format:'pem'},privateKeyEncoding:{type:'pkcs8',format:'pem'}});f.writeFileSync(process.argv[1],p.publicKey);f.writeFileSync(process.argv[2],p.privateKey)" E:\owner-signing-public.pem E:\owner-signing-private.pem
Write-Output "__KC_EXIT=$LASTEXITCODE"
