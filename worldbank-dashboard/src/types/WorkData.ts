// Types for World Bank Dashboard data

export interface WorkSummary {
  Item: string;
  'Cantidad Ejecutada': number | string;
  Unidad: string;
}

export interface WorkDetail {
  Sección: number | string;
  Start_date: string;
  End_date: string;
  'Título Sección': string;
  Tipo: string;
  Lugar: string;
  Item: string;
  Cantidad: number | string;
  Unidad: string;
  Página: string | number;
  Total?: number | string;
  Observaciones?: string;
}

export interface WorkActivity {
  Number: number;
  Sección: number | string;
  Start_date: string;
  End_date: string;
  Item: string;
  Unidad: string;
  [key: string]: any; // For dynamic section columns
  Cantidad: number | string;
}

export interface SectionSummary {
  Sección: number | string;
  Título: string;
  'Cantidad Total': number | string;
  Unidad: string;
}

export interface ValidationResult {
  Unidad: string;
  'Total RESUMEN': number | string;
  'Total Detalles': number | string;
  Diferencia: number | string;
  'Diferencia %': string;
  Estado?: string;
}

export interface WorkDataFile {
  filename: string;
  period: string; // e.g., "01/24 - 08/24"
  startDate: string;
  endDate: string;
  summary: WorkSummary[];
  details: WorkDetail[];
  summaries: WorkDetail[];
  activities: WorkActivity[];
  sectionSummary: SectionSummary[];
  validation: ValidationResult[];
}

