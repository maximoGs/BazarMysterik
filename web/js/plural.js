/** Cantidad con su unidad en singular o plural: count(1, 'compra', 'compras') → '1 compra'. */
export const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
