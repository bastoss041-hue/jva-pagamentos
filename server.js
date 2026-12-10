
const express = require("express");
const path = require("path");
const crypto = require("crypto");

const app = express();

app.set("trust proxy", 1);
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

const API_URL = "https://api.abacatepay.com";

// Armazenamento temporário dos pedidos
const pagamentos = new Map();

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

// CRIAR COBRANÇA E LINK INDIVIDUAL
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

    const descricao = String(title).trim().slice(0, 140);
    const valorCentavos = Math.round(Number(amount) * 100);
    const externalId = "jva_" + crypto.randomUUID();

    const response = await fetch(
      `${API_URL}/v2/transparents/create`,
      {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          method: "PIX",
          data: {
            amount: valorCentavos,
            description: descricao,
            expiresIn: 86400,
            externalId
          }
        })
      }
    );

    const resposta = await response.json();

    if (!response.ok) {
      console.error("Erro AbacatePay:", resposta);

      return res.status(response.status).json({
        error: "Não foi possível criar a cobrança.",
        details: resposta
      });
    }

    const dados = resposta.data || resposta;

    if (!dados.id || !dados.brCode || !dados.brCodeBase64) {
      throw new Error("A AbacatePay não retornou todos os dados do Pix.");
    }

    // Identificador exclusivo para o link público
    const token = crypto.randomUUID();

    pagamentos.set(token, {
      id: dados.id,
      description: descricao,
      amount: dados.amount,
      status: dados.status,
      brCode: dados.brCode,
      brCodeBase64: dados.brCodeBase64,
      expiresAt: dados.expiresAt
    });

    const baseUrl = `${req.protocol}://${req.get("host")}`;
    const paymentUrl = `${baseUrl}/pagar.html?id=${token}`;

    return res.json({
      success: true,
      paymentUrl,
      data: {
        description: descricao,
        amount: dados.amount,
        status: dados.status
      }
    });

  } catch (error) {
    console.error("Erro ao criar pagamento:", error);

    return res.status(500).json({
      error: error.message
    });
  }
});

// BUSCAR DADOS PARA A PÁGINA PÚBLICA
app.get("/api/public-payment/:token", (req, res) => {
  const pagamento = pagamentos.get(req.params.token);

  if (!pagamento) {
    return res.status(404).json({
      error: "Pagamento não encontrado ou link expirado."
    });
  }

  return res.json({
    success: true,
    data: pagamento
  });
});

// STATUS DO SERVIDOR
app.get("/api/status", (req, res) => {
  res.json({
    status: "online",
    provider: "AbacatePay",
    environment: "test",
    temporaryStorage: true
  });
});

// PÁGINA INICIAL
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`Servidor JVA iniciado na porta ${PORT}`);
});
