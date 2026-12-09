import { getShipmentPackages } from './shipmentPackages.js';
import { getAppDate } from './appTimeZone.js';

const esc = (value) =>
  String(value ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const csv = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;

const amount = (value) => {
  const number = Number(value ?? 0);
  return Number.isFinite(number) ? Number(number.toFixed(2)) : 0;
};

const discountMultiplier = (product, mission) => {
  const discount = product?.apply_discount === false ? 0 : product?.discount_uses_global !== false && Number(mission?.discount_percentage || 0) > 0 ? Number(mission.discount_percentage) : Number(product?.discount_percentage || 0);
  return Math.max(0, 1 - discount / 100);
};

const reportProducts = (mission) => (mission.products || []).filter((product) => String(product?.status || '').toUpperCase() !== 'IN_REVIEW');
const discountedAmount = (value, product, mission) => amount(Number(value ?? 0) * discountMultiplier(product, mission));

// A plain YYYY-MM-DD is already a calendar day; a timestamp becomes its day in the system time zone
// (otherwise anything after 6 pm in Matamoros would count as the next day).
const dateOnly = (value) => {
  if (!value) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return String(value);
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? getAppDate(parsed) : String(value).slice(0, 10);
};

export const getShipmentReportDate = (shipment) => shipment.payment_date || dateOnly(shipment.created_at);
export const isShipmentInReportRange = (shipment, startDate, endDate) => {
  const date = getShipmentReportDate(shipment);
  return !!date && (!startDate || date >= startDate) && (!endDate || date <= endDate);
};


const SHIPMENT_REPORT_COLUMNS = ['Fecha', 'Cliente', 'Paqueteria', 'Costo de compra', 'Costo de venta', 'Costo del seguro', 'Costo de venta del seguro', 'Envio', 'Caja', 'Guia', 'Comentario interno'];

export const getShipmentReportRows = (shipments = [], startDate, endDate) => shipments
  .filter((shipment) => isShipmentInReportRange(shipment, startDate, endDate))
  .flatMap((shipment) => getShipmentPackages(shipment).map((box, index) => ({
    Fecha: getShipmentReportDate(shipment),
    Cliente: shipment.client_name || '',
    Paqueteria: box.carrier || '',
    'Costo de compra': amount(box.guide_price),
    'Costo de venta': amount(box.client_price),
    'Costo del seguro': amount(box.insurance_price),
    'Costo de venta del seguro': amount(box.insurance_sale_price),
    Envio: shipment.id,
    Caja: index + 1,
    Guia: box.tracking_number || '',
    'Comentario interno': shipment.internal_comment || '',
  })));

const cell = (value) => {
  const number = typeof value === 'number' && Number.isFinite(value);
  return `<Cell><Data ss:Type="${number ? 'Number' : 'String'}">${esc(value)}</Data></Cell>`;
};

const worksheet = (name, columns, rows) => `
  <Worksheet ss:Name="${esc(name)}">
    <Table>
      <Row>${columns.map(cell).join('')}</Row>
      ${rows.map((row) => `<Row>${columns.map((column) => cell(row[column])).join('')}</Row>`).join('')}
    </Table>
  </Worksheet>`;

export const downloadGeneralWorkbook = ({ missions = [], shipments = [], expenses = [], users = [], startDate, endDate }) => {
  const from = startDate ? new Date(`${startDate}T00:00:00`) : null;
  const to = endDate ? new Date(`${endDate}T23:59:59`) : null;
  const inRange = (value) => {
    const time = new Date(value || '').getTime();
    if (!Number.isFinite(time)) return false;
    return (!from || time >= from.getTime()) && (!to || time <= to.getTime());
  };
  const userById = new Map((users || []).map((user) => [Number(user.id), user]));
  const payerName = (product, mission) =>
    product?.payer_username ||
    userById.get(Number(product?.payer))?.username ||
    mission?.payer_username ||
    userById.get(Number(mission?.payer))?.username ||
    '';
  const shoppingColumns = ['Fecha', 'Cliente', 'Producto', 'Store Price (USD)', 'Store Price (USD+TAX)', 'Final Price (MXN)', 'Status', 'Tienda', 'Quien lo pago'];
  const shoppingRows = (missions || []).filter((mission) => inRange(mission.start_time)).flatMap((mission) =>
    reportProducts(mission).map((product) => {
      const storePrice = discountedAmount(product.real_price, product, mission);
      const tax = Number(mission.tax_percentage || 0) / 100;
      return {
        Fecha: dateOnly(mission.start_time),
        Cliente: product.client_name || '',
        Producto: product.name || '',
        'Store Price (USD)': storePrice,
        'Store Price (USD+TAX)': amount(storePrice * (1 + tax)),
        'Final Price (MXN)': discountedAmount(product.charged_price ?? product.real_price, product, mission),
        Status: product.status || '',
        Tienda: product.store_name || mission.store_name || mission.name || '',
        'Quien lo pago': payerName(product, mission),
      };
    }),
  );
  const envioColumns = SHIPMENT_REPORT_COLUMNS;
  const envioRows = getShipmentReportRows(shipments, startDate, endDate);
  const gastoColumns = ['Fecha', 'Tipo de gasto', 'Descripcion', 'Monto'];
  const gastoRows = (expenses || []).filter((expense) => inRange(expense.expense_date)).map((expense) => ({
    Fecha: dateOnly(expense.expense_date),
    'Tipo de gasto': expense.expense_type || '',
    Descripcion: expense.description || '',
    Monto: amount(expense.amount),
  }));
  const workbook = `<?xml version="1.0"?>
    <?mso-application progid="Excel.Sheet"?>
    <Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
      xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
      ${worksheet('SHOPPIING', shoppingColumns, shoppingRows)}
      ${worksheet('ENVIOS', envioColumns, envioRows)}
      ${worksheet('GASTOS', gastoColumns, gastoRows)}
    </Workbook>`;
  const blob = new Blob([workbook], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const filename = `reporte_general_${startDate || 'inicio'}_${endDate || 'fin'}.xls`;
  if (typeof navigator !== 'undefined' && navigator.msSaveOrOpenBlob) {
    navigator.msSaveOrOpenBlob(blob, filename);
    return;
  }
  const link = document.createElement('a');
  link.download = filename;
  if (typeof URL !== 'undefined' && URL.createObjectURL) {
    const url = URL.createObjectURL(blob);
    link.href = url;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 0);
    return;
  }
  link.href = `data:application/vnd.ms-excel;charset=utf-8,${encodeURIComponent(workbook)}`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
};

export const downloadGeneralCsv = ({ missions = [], shipments = [], expenses = [], users = [], startDate, endDate }) => {
  const from = startDate ? new Date(`${startDate}T00:00:00`) : null;
  const to = endDate ? new Date(`${endDate}T23:59:59`) : null;
  const inRange = (value) => {
    const time = new Date(value || '').getTime();
    if (!Number.isFinite(time)) return false;
    return (!from || time >= from.getTime()) && (!to || time <= to.getTime());
  };
  const userById = new Map((users || []).map((user) => [Number(user.id), user]));
  const payerName = (product, mission) =>
    product?.payer_username ||
    userById.get(Number(product?.payer))?.username ||
    mission?.payer_username ||
    userById.get(Number(mission?.payer))?.username ||
    '';
  const lines = [];
  const pushSection = (title, columns, rows) => {
    lines.push(csv(title));
    lines.push(columns.map(csv).join(','));
    rows.forEach((row) => lines.push(columns.map((column) => csv(row[column])).join(',')));
    lines.push('');
  };
  pushSection('SHOPPIING', ['Fecha', 'Cliente', 'Producto', 'Store Price (USD)', 'Store Price (USD+TAX)', 'Final Price (MXN)', 'Status', 'Tienda', 'Quien lo pago'], (missions || []).filter((mission) => inRange(mission.start_time)).flatMap((mission) =>
    reportProducts(mission).map((product) => {
      const storePrice = discountedAmount(product.real_price, product, mission);
      return {
        Fecha: dateOnly(mission.start_time),
        Cliente: product.client_name || '',
        Producto: product.name || '',
        'Store Price (USD)': storePrice,
        'Store Price (USD+TAX)': amount(storePrice * (1 + Number(mission.tax_percentage || 0) / 100)),
        'Final Price (MXN)': discountedAmount(product.charged_price ?? product.real_price, product, mission),
        Status: product.status || '',
        Tienda: product.store_name || mission.store_name || mission.name || '',
        'Quien lo pago': payerName(product, mission),
      };
    }),
  ));
  pushSection('ENVIOS', SHIPMENT_REPORT_COLUMNS, getShipmentReportRows(shipments, startDate, endDate).map((row) => {
    const comment = row['Comentario interno'];
    return /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(comment)
      ? { ...row, 'Comentario interno': "'" + comment }
      : row;
  }));
  pushSection('GASTOS', ['Fecha', 'Tipo de gasto', 'Descripcion', 'Monto'], (expenses || []).filter((expense) => inRange(expense.expense_date)).map((expense) => ({
    Fecha: dateOnly(expense.expense_date),
    'Tipo de gasto': expense.expense_type || '',
    Descripcion: expense.description || '',
    Monto: amount(expense.amount),
  })));
  const blob = new Blob([`\uFEFF${lines.join('\n')}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `reporte_general_${startDate || 'inicio'}_${endDate || 'fin'}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 0);
};
