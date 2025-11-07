// Utility to load and parse Excel/CSV data for World Bank Dashboard

// Note: xlsx import removed for now - will use CSV files instead
// import * as XLSX from 'xlsx';
import { WorkDataFile, WorkSummary, WorkDetail, WorkActivity, SectionSummary, ValidationResult } from '../types/WorkData';

export const loadWorkDataFromExcel = async (filePath: string): Promise<WorkDataFile> => {
  // In a real app, this would fetch from a server or use a file input
  // For now, we'll create a mock structure that can be replaced with actual file loading
  
  // Extract period from filename (e.g., TR_010824_DGOMV_extracted.xlsx -> "01/24 - 08/24")
  const filename = filePath.split('/').pop() || filePath;
  const periodMatch = filename.match(/TR_(\d{2})(\d{2})(\d{2})_DGOMV_extracted/);
  
  let startDate = '';
  let endDate = '';
  let period = '';
  
  if (periodMatch) {
    const startMonth = periodMatch[1];
    const endMonth = periodMatch[2];
    const year = '20' + periodMatch[3];
    startDate = `${startMonth}/${year.slice(-2)}`;
    endDate = `${endMonth}/${year.slice(-2)}`;
    period = `${startDate} - ${endDate}`;
  }

  return {
    filename,
    period,
    startDate,
    endDate,
    summary: [],
    details: [],
    summaries: [],
    activities: [],
    sectionSummary: [],
    validation: []
  };
};

// Excel file parsing - commented out until xlsx is properly configured
// export const parseExcelFile = (file: File): Promise<WorkDataFile> => {
//   return new Promise((resolve, reject) => {
//     const reader = new FileReader();
//     
//     reader.onload = (e) => {
//       try {
//         const data = new Uint8Array(e.target?.result as ArrayBuffer);
//         const workbook = XLSX.read(data, { type: 'array' });
//         
//         const result: WorkDataFile = {
//           filename: file.name,
//           period: '',
//           startDate: '',
//           endDate: '',
//           summary: [],
//           details: [],
//           summaries: [],
//           activities: [],
//           sectionSummary: [],
//           validation: []
//         };

//         // Parse each sheet
//         workbook.SheetNames.forEach((sheetName: string) => {
//           const worksheet = workbook.Sheets[sheetName];
//           const jsonData = XLSX.utils.sheet_to_json(worksheet);

//           switch (sheetName) {
//             case 'RESUMEN REPORTADO':
//               result.summary = jsonData as WorkSummary[];
//               break;
//             case 'DETALLES COMPLETOS':
//               result.details = jsonData as WorkDetail[];
//               break;
//             case 'RESUMENES':
//               result.summaries = jsonData as WorkDetail[];
//               break;
//             case 'ACTIVIDADES':
//               result.activities = jsonData as WorkActivity[];
//               break;
//             case 'RESUMEN POR SECCION':
//               result.sectionSummary = jsonData as SectionSummary[];
//               break;
//             case 'VALIDACION':
//               result.validation = jsonData as ValidationResult[];
//               break;
//           }
//         });

//         // Extract period from filename
//         const periodMatch = file.name.match(/TR_(\d{2})(\d{2})(\d{2})_DGOMV_extracted/);
//         if (periodMatch) {
//           const startMonth = periodMatch[1];
//           const endMonth = periodMatch[2];
//           const year = '20' + periodMatch[3];
//           result.startDate = `${startMonth}/${year.slice(-2)}`;
//           result.endDate = `${endMonth}/${year.slice(-2)}`;
//           result.period = `${result.startDate} - ${result.endDate}`;
//         }

//         resolve(result);
//       } catch (error) {
//         reject(error);
//       }
//     };

//     reader.onerror = reject;
//     reader.readAsArrayBuffer(file);
//   });
// };

// For development: Load data from public folder (CSV files)
export const loadWorkDataFromCSV = async (baseFilename: string): Promise<Partial<WorkDataFile>> => {
  try {
    const [summaryRes, detailsRes, validationRes] = await Promise.all([
      fetch(`/${baseFilename}_resumen.csv`).catch(() => null),
      fetch(`/${baseFilename}_detalles.csv`).catch(() => null),
      fetch(`/${baseFilename}_validacion.csv`).catch(() => null)
    ]);

    const result: Partial<WorkDataFile> = {};

    if (summaryRes) {
      const summaryText = await summaryRes.text();
      result.summary = parseCSV(summaryText) as WorkSummary[];
    }

    if (detailsRes) {
      const detailsText = await detailsRes.text();
      result.details = parseCSV(detailsText) as WorkDetail[];
    }

    if (validationRes) {
      const validationText = await validationRes.text();
      result.validation = parseCSV(validationText) as ValidationResult[];
    }

    return result;
  } catch (error) {
    console.error('Error loading CSV data:', error);
    return {};
  }
};

const parseCSV = (csvText: string): any[] => {
  const lines = csvText.split('\n').filter(line => line.trim());
  if (lines.length < 2) return [];

  const headers = lines[0].split(',').map(h => h.trim().replace(/"/g, ''));
  const rows = lines.slice(1).map(line => {
    const values = line.split(',').map(v => v.trim().replace(/"/g, ''));
    const obj: any = {};
    headers.forEach((header, index) => {
      obj[header] = values[index] || '';
      // Try to parse numbers
      const numValue = parseFloat(obj[header]);
      if (!isNaN(numValue) && obj[header] !== '') {
        obj[header] = numValue;
      }
    });
    return obj;
  });

  return rows;
};

