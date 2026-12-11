// Configuração comercial centralizada — edite aqui os dados oficiais.
export const STORE = {
  name: "Gráfica Amei",
  tagline: "Comunicação visual",
  whatsappDisplay: "+55 71 99925-0380",
  whatsappNumber: "5571999250380",
  site: "https://graficaamei.com/",
  // Limite prático para URLs do wa.me; acima disso oferecemos copiar a mensagem.
  whatsappUrlLimit: 1900,
}

export function whatsappLink(text?: string) {
  const base = import.meta.env.VITE_VITRINE_PILOTO === "1"
    ? "/whatsapp-teste.html" : `https://wa.me/${STORE.whatsappNumber}`
  if (base.startsWith("/")) return text ? `${base}#${encodeURIComponent(text)}` : base
  return text ? `${base}?text=${encodeURIComponent(text)}` : base
}
