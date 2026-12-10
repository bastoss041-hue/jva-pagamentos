
const express = require("express");
const path = require("path");
const crypto = require("crypto");

const app = express();

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

const API_URL = "https://api.abacatepay.com";

function getAuthHeaders() {
  const apiKey = process.env.ABACATEPAY_API_KEY;

  if (!apiKey) {
    throw new Error("Chave da AbacatePay não configurada no Render.");
  }

  return {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json"
  };
}

// CRIAR COBRANÇA PIX
app.post("/api/payment-links", async (req, res) => {
  try {
    const { title, amount } = req.body;

    if (
      !title ||
      !Number.isFinite(Number(amount)) ||
      Number(amount) < 1
    ) {
      return res.status(400).json({
        error: "Informe uma descrição e um valor mínimo de R$ 1,00."
      });
    }

    const amountInCents = Math.round(Number(amount) * 100);
    const externalId = "jva_" + crypto.randomUUID();

    const response = await fetch(
      `${API_URL}/v2/transparents/create`,
      {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          method: "PIX",
          data: {
            amount: amountInCents,
            description: String(title).trim().slice(0, 140),
            expiresIn: 86400,
            externalId
          }
        })
      }
    );

    const resposta = await response.json();

    if (!response.ok) {
      console.error("Erro AbacatePay:", response.status, resposta);

      return res.status(response.status).json({
        error: "A AbacatePay não conseguiu criar a cobrança.",
        details: resposta
      });
    }

    const dados = resposta.data || resposta;

    return res.json({
      success: true,
      data: {
        id: dados.id,
        amount: dados.amount,
        status: dados.status,
        brCode: dados.brCode,
        brCodeBase64: dados.brCodeBase64,
        expiresAt: dados.expiresAt,
        externalId: dados.externalId || externalId
      }
    });

  } catch (error) {
    console.error("Erro ao criar pagamento:", error);

    return res.status(500).json({
      error: error.message
    });
  }
});

// STATUS DO SERVIDOR
app.get("/api/status", (req, res) => {
  res.json({
    status: "online",
    provider: "AbacatePay",
    environment: "test"
  });
});

// PÁGINA INICIAL
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`Servidor JVA iniciado na porta ${PORT}`);
});
