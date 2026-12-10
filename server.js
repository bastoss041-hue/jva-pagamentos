
const express = require("express");
const path = require("path");
const crypto = require("crypto");

const app = express();

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

const API_URL = "https://api.abacatepay.com/v2";

// AUTENTICAÇÃO ABACATEPAY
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

// CRIAR COBRANÇA PIX TRANSPARENTE
app.post("/api/payment-links", async (req, res) => {
  try {
    const { title, amount } = req.body;

    const numericAmount = Number(amount);

    if (
      !title ||
      !Number.isFinite(numericAmount) ||
      numericAmount < 1
    ) {
      return res.status(400).json({
        error: "Informe uma descrição e um valor mínimo de R$ 1,00."
      });
    }

    const amountInCents = Math.round(numericAmount * 100);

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
            externalId: externalId
          }
        })
      }
    );

    const result = await response.json();

    if (!response.ok || result.success === false) {
      console.error(
        "Erro AbacatePay:",
        response.status,
        result
      );

      return res.status(response.status).json({
        error: "A AbacatePay não conseguiu criar a cobrança.",
        details: result
      });
    }

    const payment = result.data;

    if (!payment || !payment.id || !payment.brCode) {
      console.error("Resposta inesperada da AbacatePay:", result);

      return res.status(502).json({
        error: "A cobrança foi solicitada, mas os dados Pix não vieram completos.",
        details: result
      });
    }

    console.log("Cobrança Pix criada:", payment.id);

    return res.json({
      success: true,
      data: {
        id: payment.id,
        amount: payment.amount,
        status: payment.status,
        brCode: payment.brCode,
        brCodeBase64: payment.brCodeBase64,
        expiresAt: payment.expiresAt,
        externalId: externalId
      }
    });

  } catch (error) {
    console.error("Erro ao criar Pix:", error);

    return res.status(500).json({
      error: error.message || "Erro interno ao criar cobrança."
    });
  }
});

// STATUS DO SERVIDOR
app.get("/api/status", (req, res) => {
  res.json({
    status: "online",
    paymentProvider: "AbacatePay",
    environment: "test"
  });
});

// PÁGINA INICIAL
app.get("*", (req, res) => {
  res.sendFile(
    path.join(__dirname, "public", "index.html")
  );
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`Servidor JVA iniciado na porta ${PORT}`);
});
