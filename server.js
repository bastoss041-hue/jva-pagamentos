
const express = require("express");
const path = require("path");

const app = express();

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

app.post("/api/payment-links", async (req, res) => {
  try {
    const secretKey = process.env.BEEHIVE_SECRET_KEY;

    if (!secretKey) {
      return res.status(500).json({
        error: "Chave da Beehive não configurada no servidor."
      });
    }

    const { title, amount } = req.body;

    if (!title || !Number.isFinite(Number(amount)) || Number(amount) <= 0) {
      return res.status(400).json({
        error: "Informe uma descrição e um valor válido."
      });
    }

    const credentials = Buffer.from(`${secretKey}:x`).toString("base64");

    const response = await fetch(
      "https://api.conta.paybeehive.com.br/v1/payment-links",
      {
        method: "POST",
        headers: {
          "Authorization": `Basic ${credentials}`,
          "Content-Type": "application/json"
        },
      body: JSON.stringify({
  alias: "jva-" + Date.now(),
  title: String(title).trim(),
  amount: Math.round(Number(amount) * 100),
  settings: {
            defaultPaymentMethod: "pix",
            requestAddress: false,
            requestPhone: false,
            requestDocument: false,
            traceable: false,
            card: {
              enabled: false,
              freeInstallments: 0,
              maxInstallments: 1
            },
            pix: {
              enabled: true,
              expiresInDays: 1
            },
            boleto: {
              enabled: false,
              expiresInDays: 1
            }
          }
        })
      }
    );

    const data = await response.json();

    if (!response.ok) {
      console.error("Erro Beehive:", response.status, data);
      return res.status(response.status).json({
        error: "A Beehive não conseguiu criar o link.",
        details: data
      });
    }

    return res.json(data);

  } catch (error) {
    console.error("Erro no servidor:", error);
    return res.status(500).json({
      error: "Erro interno ao gerar o pagamento."
    });
  }
});

app.get("/api/status", (req, res) => {
  res.json({ status: "online" });
});

app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`Servidor iniciado na porta ${PORT}`);
});
