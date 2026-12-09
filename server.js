
const express = require("express");
const path = require("path");

const app = express();

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

const API_URL = "https://api.conta.paybeehive.com.br/v1";

function getAuthHeaders() {
  const secretKey = process.env.BEEHIVE_SECRET_KEY;

  if (!secretKey) {
    throw new Error("Chave da Beehive não configurada no Render.");
  }

  const credentials = Buffer.from(`${secretKey}:x`).toString("base64");

  return {
    Authorization: `Basic ${credentials}`,
    "Content-Type": "application/json"
  };
}

// CRIAR NOVO LINK DE PAGAMENTO
app.post("/api/payment-links", async (req, res) => {
  try {
    const { title, amount } = req.body;

    if (!title || !Number.isFinite(Number(amount)) || Number(amount) <= 0) {
      return res.status(400).json({
        error: "Informe uma descrição e um valor válido."
      });
    }

    const response = await fetch(`${API_URL}/payment-links`, {
      method: "POST",
      headers: getAuthHeaders(),
      body: JSON.stringify({
        alias: "jva_" + Date.now(),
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
    });

    const data = await response.json();

    if (!response.ok) {
      console.error("Erro Beehive ao criar:", response.status, data);

      return res.status(response.status).json({
        error: "A Beehive não conseguiu criar o link.",
        details: data
      });
    }

    return res.json(data);

  } catch (error) {
    console.error("Erro ao criar pagamento:", error);

    return res.status(500).json({
      error: error.message
    });
  }
});

// ATUALIZAR O LINK DE TESTE 86405
app.put("/api/payment-links/:id", async (req, res) => {
  try {
    const id = req.params.id;

    if (id !== "86405") {
      return res.status(400).json({
        error: "Esta rota está limitada ao link de teste 86405."
      });
    }

    const response = await fetch(`${API_URL}/payment-links/${id}`, {
      method: "PUT",
      headers: getAuthHeaders(),
      body: JSON.stringify({
        alias: "jva_1796826929267",
        title: "JVA TESTE",
        amount: 500,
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
    });

    const data = await response.json();

    console.log("Resposta da atualização:", response.status, data);

    return res.status(response.status).json(data);

  } catch (error) {
    console.error("Erro ao atualizar link:", error);

    return res.status(500).json({
      error: error.message
    });
  }
});

// STATUS DO SERVIDOR
app.get("/api/status", (req, res) => {
  res.json({ status: "online" });
});

// PÁGINA INICIAL
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`Servidor iniciado na porta ${PORT}`);
});
