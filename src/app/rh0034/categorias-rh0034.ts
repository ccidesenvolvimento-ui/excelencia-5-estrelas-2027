export const categorias = [
  { id: 1, nome: "Florestal" },
  { id: 2, nome: "Sucro" },
  { id: 3, nome: "Mineração" },
  { id: 4, nome: "Bebidas" },
  { id: 5, nome: "Rodoviário – Cavalo Mecânico" },
  { id: 6, nome: "Motoristas de Truck/Toco" },
  { id: 7, nome: "E-commerce" },
  { id: 8, nome: "Operadores de Máquinas e Tratores" },
];

export function nomeCategoriaRh0034(
  id: number | string | null
): string {
  if (id === null) return "Pendente";

  return categorias.find(
    categoria => String(categoria.id) === String(id)
  )?.nome ?? "Categoria não identificada";
}
