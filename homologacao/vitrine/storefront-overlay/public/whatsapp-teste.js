let message = "Contato geral com a Gráfica Amei.";
try { if (location.hash.length > 1) message = decodeURIComponent(location.hash.slice(1)); }
catch { message = "Não foi possível ler a mensagem do teste."; }
document.getElementById("resumo").textContent = message;
if (location.hash) history.replaceState(null, "", location.pathname);
