export const formatCurrency = (value) => {
  const num = Number(value) || 0;
  return num.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
};

export const formatDateBR = (isoDateString) => {
  if (!isoDateString) return '';
  const [year, month, day] = isoDateString.split('T')[0].split('-');
  return `${day}/${month}/${year}`;
};

export const parseDateBRToISO = (brDate) => {
  const parts = brDate.split('/');
  if (parts.length !== 3) return new Date().toISOString().split('T')[0];
  const [day, month, year] = parts;
  if (day.length !== 2 || month.length !== 2 || year.length !== 4) {
    return new Date().toISOString().split('T')[0];
  }
  return `${year}-${month}-${day}`;
};

export const getTodayBR = () => {
  const today = new Date();
  const dd = String(today.getDate()).padStart(2, '0');
  const mm = String(today.getMonth() + 1).padStart(2, '0');
  const yyyy = today.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
};

export const addMonthsToISO = (isoDate, monthsToAdd) => {
  const [year, month, day] = isoDate.split('-').map(Number);
  const date = new Date(year, month - 1 + monthsToAdd, day);
  if (date.getDate() !== day) {
    date.setDate(0);
  }
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
};
