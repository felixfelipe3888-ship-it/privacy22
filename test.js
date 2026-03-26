const checkout = require('./netlify/functions/checkout.js');

(async () => {
    try {
        const event = {
            httpMethod: 'POST',
            body: JSON.stringify({
                amount: 19.99,
                client: {
                    name: "Test",
                    document: "12345678909",
                    email: "test@test.com"
                }
            })
        };
        const response = await checkout.handler(event, {});
        console.log("Response:", response);
    } catch (e) {
        console.error("Crash:", e);
    }
})();
