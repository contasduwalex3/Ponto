import { read, utils, write, WorkBook, WorkSheet } from 'xlsx';
import { RawRecord, ProcessedShift, ProcessingConfig, DailyWorkerRecord } from '../types';

export const DEFAULT_CONFIG: ProcessingConfig = {
  shiftThresholdHours: 8, 
  lunchMinDuration: 45, // minutes
  lunchMaxDuration: 75, // minutes
  defaultLunchDuration: 60, // minutes
};

// Helper to format Date to YYYY-MM-DD HH:mm:ss
export const formatDateFull = (date: Date): string => {
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
};

// Helper to format Date to YYYY-MM-DD
export const formatDateOnly = (date: Date): string => {
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

// Helper to format Duration MS to HH:MM:SS
export const formatDuration = (ms: number): string => {
  if (ms < 0) ms = 0;
  const totalSeconds = Math.floor(ms / 1000);
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
};

// Helper for setting specific time on a date
const setDateTime = (baseDate: Date, hours: number, minutes: number): Date => {
    const newDate = new Date(baseDate);
    newDate.setHours(hours, minutes, 0, 0);
    return newDate;
};

// Helper to determine the target Lunch Window based on Shift Start Time
const getLunchWindow = (shiftStart: Date): { start: Date, end: Date } => {
    const startHour = shiftStart.getHours();
    let windowStart: Date;
    let windowEnd: Date;

    if (startHour >= 5 && startHour < 13) {
        // MORNING SHIFT: Window 10:30 - 14:30
        windowStart = setDateTime(shiftStart, 10, 30);
        windowEnd = setDateTime(shiftStart, 14, 30);
    } else if (startHour >= 13 && startHour < 18) {
        // AFTERNOON SHIFT: Window 17:30 - 20:00
        windowStart = setDateTime(shiftStart, 17, 30);
        windowEnd = setDateTime(shiftStart, 20, 0);
    } else {
        // NIGHT SHIFT: Window 00:30 - 03:00
        // Handle date crossing. If shift started >= 18:00, the window is next day.
        const refDate = new Date(shiftStart);
        if (startHour >= 18) {
            refDate.setDate(refDate.getDate() + 1);
        }
        windowStart = setDateTime(refDate, 0, 30);
        windowEnd = setDateTime(refDate, 3, 0);
    }
    return { start: windowStart, end: windowEnd };
};

// Helper to generate random duration between 60 and 65 minutes
const getRandomLunchDurationMs = () => {
    const min = 60;
    const max = 65;
    const randomMinutes = Math.floor(Math.random() * (max - min + 1) + min);
    return randomMinutes * 60 * 1000;
};

export const processTimesheetFile = async (file: File, config: ProcessingConfig = DEFAULT_CONFIG): Promise<ProcessedShift[]> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = (e) => {
      try {
        const data = e.target?.result;
        const workbook = read(data, { type: 'array', cellDates: true, dense: true });
        const sheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];
        const jsonData = utils.sheet_to_json(worksheet);

        const rawRecords: RawRecord[] = parseRawData(jsonData);
        const processed = processRecords(rawRecords, config);
        resolve(processed);
      } catch (err) {
        reject(err);
      }
    };

    reader.onerror = (err) => reject(err);
    reader.readAsArrayBuffer(file);
  });
};

export const processDailyWorkers = async (file: File): Promise<DailyWorkerRecord[]> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = e.target?.result;
        const workbook = read(data, { type: 'array', cellDates: true, dense: true });
        const sheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];
        const jsonData = utils.sheet_to_json(worksheet);

        const rawRecords: RawRecord[] = parseRawData(jsonData);
        const processed = calculateDailyWorkers(rawRecords);
        resolve(processed);
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = (err) => reject(err);
    reader.readAsArrayBuffer(file);
  });
};

const calculateDailyWorkers = (records: RawRecord[]): DailyWorkerRecord[] => {
  const output: DailyWorkerRecord[] = [];
  
  const THRESHOLD_HOURS = 12;
  const MAX_SHIFT_DURATION_HOURS = 16;

  // 1. Group by Person
  const groupedByPerson = new Map<string, RawRecord[]>();
  records.forEach(r => {
    if (!groupedByPerson.has(r.Pessoa)) groupedByPerson.set(r.Pessoa, []);
    groupedByPerson.get(r.Pessoa)?.push(r);
  });

  // 2. Process each person
  groupedByPerson.forEach((personRecords, personName) => {
    // Sort chronologically
    personRecords.sort((a, b) => a.DataHora.getTime() - b.DataHora.getTime());

    let currentShiftPunches: RawRecord[] = [];

    const finalizeShift = (punches: RawRecord[]) => {
        if (punches.length === 0) return;
        
        const firstRecord = punches[0];
        const lastRecord = punches[punches.length - 1];
        
        const start = firstRecord.DataHora;
        const end = lastRecord.DataHora;
        let durationMs = end.getTime() - start.getTime();

        // --- STRICT INTERVAL ANALYSIS ---
        const { start: windowStart, end: windowEnd } = getLunchWindow(start);
        const punchDates = punches.map(p => p.DataHora);
        const gaps: { start: Date; end: Date; durationMinutes: number }[] = [];
        
        for (let i = 0; i < punchDates.length - 1; i++) {
          const gStart = punchDates[i];
          const gEnd = punchDates[i + 1];
          const diffMin = (gEnd.getTime() - gStart.getTime()) / (1000 * 60);
          gaps.push({ start: gStart, end: gEnd, durationMinutes: diffMin });
        }

        // STRICT RULE: Only accept gaps between 45 and 75 minutes located inside the window
        const validGap = gaps.find(g => {
             // 1. Duration Check (45 to 75 min)
             const isDurationValid = g.durationMinutes >= 45 && g.durationMinutes <= 75;
             if (!isDurationValid) return false;

             // 2. Window Overlap Check
             const overlapStart = new Date(Math.max(g.start.getTime(), windowStart.getTime()));
             const overlapEnd = new Date(Math.min(g.end.getTime(), windowEnd.getTime()));
             
             // Check if there is significant overlap (e.g. at least 1 minute inside window)
             return overlapStart < overlapEnd; 
        });

        if (validGap) {
            // Natural lunch found
            const breakMs = validGap.durationMinutes * 60 * 1000;
            durationMs -= breakMs;
        } else {
            // No natural lunch found? Apply ARTIFICIAL lunch rules
            // Only deduct artificial lunch if shift is long enough (e.g. > 6h)
            const shiftDurationHours = durationMs / (1000 * 60 * 60);
            if (shiftDurationHours > 6) {
                // Deduct random 60-65 min
                const artificialDurationMs = getRandomLunchDurationMs();
                durationMs -= artificialDurationMs;
            }
        }
        // -------------------------------------------

        // Metadata extraction
        const originalRow = firstRecord.OriginalRow || {};
        const keys = Object.keys(originalRow);
        const findVal = (keywords: string[]) => {
          const key = keys.find(k => keywords.some(kw => k.toLowerCase().includes(kw)));
          return key ? String(originalRow[key]).trim() : '';
        };

        const cpf = findVal(['cpf', 'documento']);
        const categoria = findVal(['categoria', 'função', 'funcao', 'cargo']);
        const grupo = firstRecord.Grupo && firstRecord.Grupo !== 'Default' 
            ? firstRecord.Grupo 
            : findVal(['grupo de pessoa', 'grupo', 'departamento', 'setor', 'depto']);

        output.push({
            id: `${personName}-${start.getTime()}`,
            nome: personName,
            cpf: cpf,
            data: formatDateOnly(start), 
            chegada: start,
            saida: end,
            horaTotal: formatDuration(durationMs),
            categoria: categoria,
            grupo: grupo
        });
    };

    for (let i = 0; i < personRecords.length; i++) {
        const record = personRecords[i];
        
        if (currentShiftPunches.length === 0) {
            currentShiftPunches.push(record);
        } else {
            const lastRecord = currentShiftPunches[currentShiftPunches.length - 1];
            const firstInShift = currentShiftPunches[0];

            const diffHours = (record.DataHora.getTime() - lastRecord.DataHora.getTime()) / (1000 * 60 * 60);
            const totalDuration = (record.DataHora.getTime() - firstInShift.DataHora.getTime()) / (1000 * 60 * 60);

            if (diffHours <= THRESHOLD_HOURS && totalDuration <= MAX_SHIFT_DURATION_HOURS) {
                currentShiftPunches.push(record);
            } else {
                finalizeShift(currentShiftPunches);
                currentShiftPunches = [record];
            }
        }
    }
    finalizeShift(currentShiftPunches);
  });

  return output.sort((a, b) => {
    if (a.nome < b.nome) return -1;
    if (a.nome > b.nome) return 1;
    return new Date(a.chegada).getTime() - new Date(b.chegada).getTime();
  });
};

export const exportDailyWorkersExcel = (data: DailyWorkerRecord[]) => {
  const rows = data.map(r => ({
    "NOME": r.nome,
    "CPF": r.cpf,
    "DATA": r.data, 
    "DATA/HORA CHEGADA": formatDateFull(r.chegada),
    "DATA/HORA SAÍDA": formatDateFull(r.saida),
    "HORA TOTAL": r.horaTotal,
    "CATEGORIA": r.categoria,
    "GRUPO DE PESSOAS": r.grupo
  }));

  const ws: WorkSheet = utils.json_to_sheet(rows);
  ws['!cols'] = [{ wch: 35 }, { wch: 15 }, { wch: 12 }, { wch: 22 }, { wch: 22 }, { wch: 15 }, { wch: 15 }, { wch: 20 }];

  const wb: WorkBook = utils.book_new();
  utils.book_append_sheet(wb, ws, "Analise Diaristas");
  const wbout = write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([wbout], { type: "application/octet-stream" });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `Analise_Diaristas_${new Date().getTime()}.xlsx`;
  a.click();
  window.URL.revokeObjectURL(url);
};

export const mergeFiles = async (files: File[]): Promise<{ file: File, count: number }> => {
  const allRows: any[][] = [];
  let headerRow: any[] | null = null;
  let totalRows = 0;
  
  const readFile = (file: File): Promise<any[][]> => {
      return new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = (e) => {
              try {
                  const data = e.target?.result;
                  const workbook = read(data, { type: 'array', dense: true });
                  const sheetName = workbook.SheetNames[0];
                  const worksheet = workbook.Sheets[sheetName];
                  const jsonData = utils.sheet_to_json<any[]>(worksheet, { header: 1 });
                  resolve(jsonData);
              } catch (err) {
                  reject(err);
              }
          };
          reader.onerror = reject;
          reader.readAsArrayBuffer(file);
      });
  };

  try {
      for (let i = 0; i < files.length; i++) {
          const rows = await readFile(files[i]);
          if (rows && rows.length > 0) {
              if (allRows.length === 0 && !headerRow) {
                  headerRow = rows[0]; 
                  for (const row of rows) allRows.push(row);
                  totalRows += (rows.length - 1);
              } else {
                  for (let j = 1; j < rows.length; j++) {
                      allRows.push(rows[j]);
                      totalRows++;
                  }
              }
          }
      }

      if (allRows.length <= 1) throw new Error("Nenhum dado encontrado para mesclar.");

      const ws = utils.aoa_to_sheet(allRows, { dense: true } as any);
      const wb = utils.book_new();
      utils.book_append_sheet(wb, ws, "Unificado");
      
      const wbout = write(wb, { bookType: 'xlsx', type: 'array' });
      const blob = new Blob([wbout], { type: "application/octet-stream" });
      
      const fileName = `Unificado_${new Date().getTime()}.xlsx`;
      const file = new File([blob], fileName, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });

      return { file, count: totalRows };
  } catch (error) {
      console.error("Erro no merge:", error);
      throw error;
  }
};

export const downloadFile = (file: File) => {
    const url = window.URL.createObjectURL(file);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    a.click();
    window.URL.revokeObjectURL(url);
}

export const generateExcelFile = (data: any[], fileName: string): File => {
    const ws = utils.json_to_sheet(data);
    const wb = utils.book_new();
    utils.book_append_sheet(wb, ws, "Dados");
    const wbout = write(wb, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([wbout], { type: "application/octet-stream" });
    return new File([blob], fileName, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
};

export const extractGroupsFromFile = async (file: File): Promise<{ groups: string[], data: any[] }> => {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const data = e.target?.result;
                const workbook = read(data, { type: 'array', dense: true });
                const sheetName = workbook.SheetNames[0];
                const worksheet = workbook.Sheets[sheetName];
                const jsonData = utils.sheet_to_json<any>(worksheet);

                if (jsonData.length === 0) throw new Error("Planilha vazia.");

                const firstRow = jsonData[0];
                const keys = Object.keys(firstRow);
                
                const groupKey = keys.find(k => {
                    const h = k.toLowerCase();
                    return h.includes('grupo de pessoa') || h.includes('grupo') || h.includes('departamento') || h.includes('setor') || h.includes('depto') || h.includes('category');
                });

                if (!groupKey) throw new Error("Não foi possível identificar automaticamente a coluna de 'Grupo'.");

                const groupsSet = new Set<string>();
                jsonData.forEach(row => {
                    if (row[groupKey]) {
                        groupsSet.add(String(row[groupKey]).trim());
                    }
                });

                resolve({ 
                    groups: Array.from(groupsSet).sort(),
                    data: jsonData
                });

            } catch (err) {
                reject(err);
            }
        };
        reader.onerror = reject;
        reader.readAsArrayBuffer(file);
    });
};

export const filterRecordsByGroup = async (file: File, selectedGroup: string): Promise<{ file: File, count: number, filteredData: any[] }> => {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const data = e.target?.result;
                const workbook = read(data, { type: 'array', dense: true });
                const sheetName = workbook.SheetNames[0];
                const worksheet = workbook.Sheets[sheetName];
                const jsonData = utils.sheet_to_json<any>(worksheet);

                const keys = Object.keys(jsonData[0] || {});
                const groupKey = keys.find(k => {
                    const h = k.toLowerCase();
                    return h.includes('grupo de pessoa') || h.includes('grupo') || h.includes('departamento') || h.includes('setor') || h.includes('depto');
                });

                if (!groupKey) throw new Error("Coluna de grupo não encontrada.");

                const filtered = jsonData.filter(row => String(row[groupKey]).trim() === selectedGroup);
                
                const nameKey = keys.find(k => k.toLowerCase().includes('nome') || k.toLowerCase().includes('pessoa'));
                
                filtered.sort((a, b) => {
                    if (nameKey) {
                        const nameA = String(a[nameKey]).toLowerCase();
                        const nameB = String(b[nameKey]).toLowerCase();
                        if (nameA < nameB) return -1;
                        if (nameA > nameB) return 1;
                    }
                    return 0;
                });

                const newFile = generateExcelFile(filtered, `Filtrado_${selectedGroup}_${file.name}`);
                
                resolve({
                    file: newFile,
                    count: filtered.length,
                    filteredData: filtered
                });

            } catch (err) {
                reject(err);
            }
        };
        reader.onerror = reject;
        reader.readAsArrayBuffer(file);
    });
};

const parseRawData = (jsonData: any[]): RawRecord[] => {
  const records: RawRecord[] = [];

  jsonData.forEach((row) => {
    const keys = Object.keys(row);
    
    const personKey = keys.find(k => {
        const header = k.toLowerCase();
        return header.includes('pessoa') || header.includes('nome') || header.includes('funcionario') || header.includes('empregado');
    });

    if (!personKey) return;
    const personName = String(row[personKey]).trim();
    if (!personName) return;

    const groupKey = keys.find(k => {
        const h = k.toLowerCase();
        return h.includes('grupo de pessoa') || h.includes('grupo') || h.includes('depto');
    });
    const group = groupKey ? String(row[groupKey]).trim() : 'Default';

    keys.forEach(key => {
        if (key === personKey || key === groupKey) return; 

        const headerLower = key.toLowerCase();
        if (
            headerLower.includes('total') || 
            headerLower.includes('saldo') || 
            headerLower.includes('banco') || 
            headerLower.includes('horas') ||
            headerLower.includes('hrs') || 
            headerLower.includes('trab') || 
            headerLower.includes('obs')
        ) {
            return;
        }

        const val = row[key];
        let dateVal: Date | null = null;

        if (val instanceof Date) {
             dateVal = val;
        } 
        else if (typeof val === 'string' && val.length > 8) {
             const parsed = new Date(val);
             if (!isNaN(parsed.getTime())) {
                 dateVal = parsed;
             }
        }

        if (dateVal) {
            const isMidnight = dateVal.getHours() === 0 && dateVal.getMinutes() === 0 && dateVal.getSeconds() === 0;
            const isInvalidYear = dateVal.getFullYear() < 2020;

            if (!isMidnight && !isInvalidYear) {
                records.push({
                    Pessoa: personName,
                    DataHora: dateVal,
                    Grupo: group,
                    OriginalRow: row,
                });
            }
        }
    });
  });

  return records.sort((a, b) => {
    if (a.Pessoa < b.Pessoa) return -1;
    if (a.Pessoa > b.Pessoa) return 1;
    return a.DataHora.getTime() - b.DataHora.getTime();
  });
};

const processRecords = (records: RawRecord[], config: ProcessingConfig): ProcessedShift[] => {
  const shifts: ProcessedShift[] = [];
  const groupedByPerson = new Map<string, RawRecord[]>();

  records.forEach(r => {
    if (!groupedByPerson.has(r.Pessoa)) groupedByPerson.set(r.Pessoa, []);
    groupedByPerson.get(r.Pessoa)?.push(r);
  });

  groupedByPerson.forEach((personRecords, personName) => {
    personRecords.sort((a, b) => a.DataHora.getTime() - b.DataHora.getTime());

    let currentShiftPunches: RawRecord[] = [];
    
    const finalizeShift = (punches: RawRecord[]) => {
       if (punches.length === 0) return;

       const start = punches[0].DataHora;
       const end = punches[punches.length - 1].DataHora;

       let lunchStart: Date | null = null;
       let lunchEnd: Date | null = null;
       let lunchType: 'NORMAL' | 'EXTENDED_CAPPED' | 'ARTIFICIAL' | 'NONE' = 'NONE';
       
       let workedMs = end.getTime() - start.getTime();

       // --- STRICT LUNCH RULES ---
       // 1. Get official window
       const { start: winStart, end: winEnd } = getLunchWindow(start);

       // 2. Scan for valid gap inside window with valid duration
       const punchDates = punches.map(p => p.DataHora);
       let foundValidLunch = false;

       // Look for "natural" gaps first
       for (let i = 0; i < punchDates.length - 1; i++) {
           const gapStart = punchDates[i];
           const gapEnd = punchDates[i+1];
           const gapMs = gapEnd.getTime() - gapStart.getTime();
           const gapMinutes = gapMs / (1000 * 60);

           // RULE 1: STRICT DURATION (45-75 min)
           if (gapMinutes >= config.lunchMinDuration && gapMinutes <= config.lunchMaxDuration) {
               
               // RULE 2: STRICT WINDOW OVERLAP
               // Check if this gap overlaps with the designated lunch window
               const overlapStart = new Date(Math.max(gapStart.getTime(), winStart.getTime()));
               const overlapEnd = new Date(Math.min(gapEnd.getTime(), winEnd.getTime()));

               if (overlapStart < overlapEnd) {
                   // Found a valid lunch!
                   lunchStart = gapStart;
                   lunchEnd = gapEnd;
                   lunchType = 'NORMAL';
                   workedMs -= gapMs; // Deduct actual break
                   foundValidLunch = true;
                   break; // Stop looking, we found the main lunch
               }
           }
       }

       if (!foundValidLunch) {
           // 3. ARTIFICIAL LUNCH
           // If no valid punch found, checks if shift is long enough to require lunch (> 6h)
           const shiftDurationHours = workedMs / (1000 * 60 * 60);
           
           if (shiftDurationHours > 6) {
               lunchType = 'ARTIFICIAL';
               const artificialDurationMs = getRandomLunchDurationMs(); // 60-65m
               workedMs -= artificialDurationMs;
               
               // Place artificial lunch at start of window (or start of shift + 4h if window invalid)
               let artificialStart = new Date(winStart);
               if (artificialStart < start) artificialStart = new Date(start.getTime() + 4 * 60 * 60 * 1000);
               
               lunchStart = artificialStart;
               lunchEnd = new Date(artificialStart.getTime() + artificialDurationMs);
           }
       }

       shifts.push({
           id: `${personName}-${start.getTime()}`,
           person: personName,
           date: formatDateOnly(start),
           startTime: start,
           lunchStart: lunchStart,
           lunchEnd: lunchEnd,
           endTime: end,
           workedHours: workedMs / (1000 * 60 * 60),
           workedTimeStr: formatDuration(workedMs),
           lunchType: lunchType,
           warnings: []
       });
    };

    for (let i = 0; i < personRecords.length; i++) {
        const record = personRecords[i];
        
        if (currentShiftPunches.length === 0) {
            currentShiftPunches.push(record);
        } else {
            const lastRecord = currentShiftPunches[currentShiftPunches.length - 1];
            
            const diffHours = (record.DataHora.getTime() - lastRecord.DataHora.getTime()) / (1000 * 60 * 60);
            
            if (diffHours <= config.shiftThresholdHours) {
                currentShiftPunches.push(record);
            } else {
                finalizeShift(currentShiftPunches);
                currentShiftPunches = [record];
            }
        }
    }
    finalizeShift(currentShiftPunches);
  });

  return shifts;
};

export const processInformationIntersection = async (file1: File, file2: File): Promise<{ filteredData: any[], initialCount: number, finalCount: number }> => {
    const readAndExtractNames = async (file: File): Promise<{ rows: any[], names: Set<string> }> => {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => {
                try {
                    const data = e.target?.result;
                    const workbook = read(data, { type: 'array', dense: true });
                    const sheetName = workbook.SheetNames[0];
                    const worksheet = workbook.Sheets[sheetName];
                    const jsonData = utils.sheet_to_json<any>(worksheet);
                    
                    const names = new Set<string>();
                    
                    jsonData.forEach(row => {
                         const keys = Object.keys(row);
                         const nameKey = keys.find(k => {
                            const h = k.toLowerCase();
                            return h.includes('nome') || h.includes('pessoa') || h.includes('funcionario');
                         });
                         if (nameKey && row[nameKey]) {
                             names.add(String(row[nameKey]).trim().toLowerCase());
                         }
                    });

                    resolve({ rows: jsonData, names });
                } catch (err) {
                    reject(err);
                }
            };
            reader.onerror = reject;
            reader.readAsArrayBuffer(file);
        });
    };

    try {
        const [data1, data2] = await Promise.all([
            readAndExtractNames(file1),
            readAndExtractNames(file2)
        ]);

        const validNames = data2.names;
        const filtered: any[] = [];

        data1.rows.forEach(row => {
             const keys = Object.keys(row);
             const nameKey = keys.find(k => {
                const h = k.toLowerCase();
                return h.includes('nome') || h.includes('pessoa') || h.includes('funcionario');
             });
             
             if (nameKey && row[nameKey]) {
                 const name = String(row[nameKey]).trim().toLowerCase();
                 if (validNames.has(name)) {
                     filtered.push(row);
                 }
             }
        });

        return {
            filteredData: filtered,
            initialCount: data1.rows.length,
            finalCount: filtered.length
        };

    } catch (error) {
        throw error;
    }
};

export const exportIntersectionExcel = (data: any[]) => {
    const ws = utils.json_to_sheet(data);
    const wb = utils.book_new();
    utils.book_append_sheet(wb, ws, "Filtrados");
    const wbout = write(wb, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([wbout], { type: "application/octet-stream" });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Cruzamento_${new Date().getTime()}.xlsx`;
    a.click();
    window.URL.revokeObjectURL(url);
};

export const exportToExcel = (shifts: ProcessedShift[]) => {
  const rows = shifts.map(s => ({
    "Pessoa": s.person,
    "Data": s.date,
    "Entrada": formatDateFull(s.startTime).split(' ')[1],
    "Inicio Almoço": s.lunchStart ? formatDateFull(s.lunchStart).split(' ')[1] : '',
    "Fim Almoço": s.lunchEnd ? formatDateFull(s.lunchEnd).split(' ')[1] : '',
    "Saida": formatDateFull(s.endTime).split(' ')[1],
    "Horas Trabalhadas": s.workedTimeStr,
    "Tipo Almoço": s.lunchType === 'ARTIFICIAL' ? 'Automático' : s.lunchType === 'NORMAL' ? 'Normal' : ''
  }));

  const ws = utils.json_to_sheet(rows);
  const wb = utils.book_new();
  utils.book_append_sheet(wb, ws, "Ponto Tratado");
  const wbout = write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([wbout], { type: "application/octet-stream" });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `Ponto_Tratado_${new Date().getTime()}.xlsx`;
  a.click();
  window.URL.revokeObjectURL(url);
};

export const exportShiftsByCategory = (shifts: ProcessedShift[]) => {
    const wb = utils.book_new();

    const categories = {
        'Manhã': (h: number) => h >= 5 && h < 13,
        'Tarde': (h: number) => h >= 13 && h < 18,
        'Noite': (h: number) => h >= 18 || h < 5
    };

    Object.entries(categories).forEach(([name, predicate]) => {
        const filtered = shifts.filter(s => predicate(s.startTime.getHours()));
        if (filtered.length > 0) {
            filtered.sort((a, b) => {
                const durA = a.workedHours;
                const durB = b.workedHours;
                if (durA <= 1 && durB <= 1) return a.person.localeCompare(b.person);
                if (durA <= 1) return 1;
                if (durB <= 1) return -1;
                return a.person.localeCompare(b.person);
            });

            const rows = filtered.map(s => ({
                "Pessoa": s.person,
                "Data": s.date,
                "Entrada": formatDateFull(s.startTime).split(' ')[1],
                "Início Almoço/Janta": s.lunchStart ? formatDateFull(s.lunchStart).split(' ')[1] : '',
                "Fim Almoço/Janta": s.lunchEnd ? formatDateFull(s.lunchEnd).split(' ')[1] : '',
                "Saida": formatDateFull(s.endTime).split(' ')[1],
                "Horas Trabalhadas": s.workedTimeStr,
                "Status": s.lunchType === 'ARTIFICIAL' ? 'Automático' : ''
            }));
            const ws = utils.json_to_sheet(rows);
            utils.book_append_sheet(wb, ws, name);
        }
    });

    const wbout = write(wb, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([wbout], { type: "application/octet-stream" });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Turnos_Separados_${new Date().getTime()}.xlsx`;
    a.click();
    window.URL.revokeObjectURL(url);
};

export const exportSingleSheet = (shifts: ProcessedShift[], sheetName: string, fileName: string) => {
    const sorted = [...shifts].sort((a, b) => {
        const durA = a.workedHours;
        const durB = b.workedHours;
        if (durA <= 1 && durB <= 1) return a.person.localeCompare(b.person);
        if (durA <= 1) return 1;
        if (durB <= 1) return -1;
        return a.person.localeCompare(b.person);
    });

    const rows = sorted.map(s => ({
        "Pessoa": s.person,
        "Data": s.date,
        "Entrada": formatDateFull(s.startTime).split(' ')[1],
        "Início Almoço/Janta": s.lunchStart ? formatDateFull(s.lunchStart).split(' ')[1] : '',
        "Fim Almoço/Janta": s.lunchEnd ? formatDateFull(s.lunchEnd).split(' ')[1] : '',
        "Saida": formatDateFull(s.endTime).split(' ')[1],
        "Horas Trabalhadas": s.workedTimeStr
    }));

    const ws = utils.json_to_sheet(rows);
    const wb = utils.book_new();
    utils.book_append_sheet(wb, ws, sheetName);
    const wbout = write(wb, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([wbout], { type: "application/octet-stream" });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.click();
    window.URL.revokeObjectURL(url);
};