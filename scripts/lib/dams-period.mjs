/*
 * O boletim de albufeiras do SNIRH é mensal e sai no início do mês seguinte. Enquanto
 * data/dams.json tiver o do mês anterior não há nada novo, e não vale a pena contactar o SNIRH.
 */
const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/** Mensagem a dizer que o boletim guardado está em dia, ou null se há que ir buscar um novo. */
export function upToDateMessage(period, now = new Date()) {
  if (!/^\d{4}-\d{2}$/.test(period || "")) return null;
  const previous = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const wanted = `${previous.getFullYear()}-${String(previous.getMonth() + 1).padStart(2, "0")}`;
  if (period < wanted) return null;
  return `Boletim de ${period} já está; o próximo sai no início de ${MONTHS[(now.getMonth() + 1) % 12]}.`;
}
