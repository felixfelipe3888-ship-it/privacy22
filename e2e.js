// native fetch in node 24

async function testCheckout() {
    try {
        console.log("👉 Iniciando requisição para http://localhost:3000/.netlify/functions/checkout...");
        const response = await fetch('http://localhost:3000/.netlify/functions/checkout', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                amount: 19.99,
                client: { name: "Test User", document: "12345678909", email: "test@domain.com" }
            })
        });

        const status = response.status;
        const text = await response.text();

        console.log(`\n✅ Status da Resposta: ${status}`);
        console.log(`📦 Corpo da Resposta:`);
        console.log(text);

        if (status === 200 && text.includes("qr_code")) {
            console.log("\n🚀 SUCESSO! O checkout gerou o PIX com sucesso através do proxy local Express.");
        } else {
            console.error("\n❌ ERRO! A resposta não conteve o esperado.");
        }
    } catch (e) {
        console.error("\n❌ FALHA CATASTRÓFICA DE REDE:", e.message);
    }
}

testCheckout();
