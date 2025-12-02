import React, { useState, useEffect } from 'react';
import FileUploader from './FileUploader';
import { processTimesheetFile, exportShiftsByCategory, exportSingleSheet, DEFAULT_CONFIG, formatDateFull } from '../services/timesheetService';
import { ProcessedShift } from '../types';
import { Sun, Moon, Sunset, Download, AlertTriangle, Layers } from 'lucide-react';

interface ShiftIdentifierProps {
  preloadedFile: File | null;
}

interface ShiftCardProps {
    title: string;
    range: string;
    icon: React.ElementType;
    colorClass: 'orange' | 'blue' | 'indigo';
    data: ProcessedShift[];
    onDownload: () => void;
}

const ShiftCard: React.FC<ShiftCardProps> = ({ title, range, icon: Icon, colorClass, data, onDownload }) => {
    // Dark mode palette adaptation
    const styles = {
        orange: {
            border: 'border-orange-500/20',
            iconBg: 'bg-orange-900/30',
            text: 'text-orange-400',
            count: 'text-orange-400'
        },
        blue: {
            border: 'border-blue-500/20',
            iconBg: 'bg-blue-900/30',
            text: 'text-blue-400',
            count: 'text-blue-400'
        },
        indigo: {
            border: 'border-indigo-500/20',
            iconBg: 'bg-indigo-900/30',
            text: 'text-indigo-400',
            count: 'text-indigo-400'
        }
    };

    const style = styles[colorClass];

    // Helper to display interval time only
    const formatInterval = (start: Date | null, end: Date | null) => {
        if (!start || !end) return '-';
        const timeStr = (d: Date) => d.toTimeString().slice(0, 5);
        return `${timeStr(start)} - ${timeStr(end)}`;
    };

    return (
        <div className={`rounded-xl border ${style.border} bg-slate-800 overflow-hidden flex flex-col shadow-sm`}>
            {/* Header */}
            <div className="p-5 border-b border-slate-700 flex justify-between items-start bg-slate-800/50">
                <div className="flex items-center gap-3">
                    <div className={`p-2 rounded-lg ${style.iconBg} ${style.text}`}>
                        <Icon className="w-6 h-6" />
                    </div>
                    <div>
                        <h3 className={`font-bold text-lg ${style.text}`}>{title}</h3>
                        <p className="text-xs text-slate-500 font-medium">{range}</p>
                    </div>
                </div>
                <div className="text-right">
                    <span className={`block text-2xl font-bold ${style.count}`}>{data.length}</span>
                    <span className="text-[10px] text-slate-500 uppercase font-bold tracking-wider">Registros</span>
                </div>
            </div>
            
            {/* Preview Table */}
            <div className="flex-1 bg-slate-800 p-0 overflow-x-auto min-h-[150px] border-b border-slate-700">
                {data.length > 0 ? (
                    <table className="w-full text-xs text-left">
                        <thead className="bg-slate-900/50 text-slate-400 font-semibold">
                            <tr>
                                <th className="px-4 py-2.5 w-1/3">Pessoa</th>
                                <th className="px-4 py-2.5 w-auto">Data</th>
                                <th className="px-4 py-2.5 w-auto">Almoço/Janta</th>
                                <th className="px-4 py-2.5 text-right">Horas</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-700">
                            {data.slice(0, 5).map((row) => (
                                <tr key={row.id} className="hover:bg-slate-700/30 transition-colors">
                                    <td className="px-4 py-2 truncate max-w-[120px] font-medium text-slate-300" title={row.person}>
                                        {row.person}
                                    </td>
                                    <td className="px-4 py-2 whitespace-nowrap text-slate-500">{row.date}</td>
                                    <td className={`px-4 py-2 whitespace-nowrap ${row.lunchType === 'ARTIFICIAL' ? 'text-orange-400 font-semibold' : 'text-slate-500'}`}>
                                        {formatInterval(row.lunchStart, row.lunchEnd)}
                                    </td>
                                    <td className="px-4 py-2 font-mono text-slate-400 text-right">{row.workedTimeStr}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                ) : (
                    <div className="h-full flex flex-col items-center justify-center p-6 text-center text-slate-500 text-sm">
                        <p>Nenhum registro encontrado neste horário.</p>
                    </div>
                )}
                {data.length > 5 && (
                    <div className="px-4 py-2 bg-slate-900/30 text-center text-xs text-slate-500 border-t border-slate-700">
                        + {data.length - 5} outros registros
                    </div>
                )}
            </div>

            {/* Footer Action */}
            <div className="p-4 bg-slate-800">
                <button 
                    onClick={onDownload}
                    disabled={data.length === 0}
                    className={`w-full flex items-center justify-center gap-2 py-2.5 rounded-lg font-semibold text-sm transition-all ${
                        data.length === 0 
                        ? 'bg-slate-700 text-slate-500 cursor-not-allowed'
                        : `hover:opacity-90 shadow-sm hover:shadow-lg ${style.iconBg} ${style.text} border ${style.border}`
                    }`}
                >
                    <Download className="w-4 h-4" />
                    Baixar {title}
                </button>
            </div>
        </div>
    );
};

const ShiftIdentifier: React.FC<ShiftIdentifierProps> = ({ preloadedFile }) => {
  const [isProcessing, setIsProcessing] = useState(false);
  const [data, setData] = useState<ProcessedShift[]>([]);
  const [error, setError] = useState<string | null>(null);

  const processFile = async (file: File) => {
    setIsProcessing(true);
    setError(null);
    setData([]);

    try {
        setTimeout(async () => {
            try {
                // Override default config: Use 12h threshold to capture overnight shifts (e.g. 22:00 - 06:00) as a single shift
                const result = await processTimesheetFile(file, {
                    ...DEFAULT_CONFIG,
                    shiftThresholdHours: 12
                });
                setData(result);
            } catch (err) {
                console.error(err);
                setError('Erro ao processar arquivo. Verifique a estrutura da planilha.');
            } finally {
                setIsProcessing(false);
            }
        }, 100);
    } catch (e) {
        setIsProcessing(false);
        setError('Erro inesperado.');
    }
  };

  const handleFileSelected = (file: File) => {
      processFile(file);
  };

  useEffect(() => {
      if (preloadedFile) {
          processFile(preloadedFile);
      }
  }, [preloadedFile]);

  const handleDownloadAll = () => {
    if (data.length > 0) {
      exportShiftsByCategory(data);
    }
  };

  const handleSingleDownload = (categoryData: ProcessedShift[], name: string) => {
      if (categoryData.length === 0) return;
      exportSingleSheet(categoryData, name, `Turno_${name}_${new Date().getTime()}.xlsx`);
  };

  // Helper to categorize shifts
  const getCategorizedData = () => {
      const morning: ProcessedShift[] = [];
      const afternoon: ProcessedShift[] = [];
      const night: ProcessedShift[] = [];

      data.forEach(shift => {
          const hour = shift.startTime.getHours();
          if (hour >= 5 && hour < 13) morning.push(shift);
          else if (hour >= 13 && hour < 18) afternoon.push(shift);
          else night.push(shift);
      });
      return { morning, afternoon, night };
  };

  const categorized = getCategorizedData();

  return (
    <div className="animate-fade-in space-y-8">
      <div className="bg-slate-800 rounded-xl shadow-lg p-6 md:p-8 border border-slate-700">
        <div className="text-center mb-6">
           <h2 className="text-2xl font-bold text-slate-100 flex items-center justify-center gap-2">
              <Layers className="w-8 h-8 text-indigo-500" />
              Separação de Turnos
           </h2>
           <p className="text-slate-400 mt-1">Identifica e separa os registros em abas: Manhã, Tarde e Noite.</p>
           <p className="text-xs text-slate-500 mt-2">
              *Considera como mesmo turno registros com intervalo de até 12h (ex: Plantões Noturnos).
              <br/>
              *Identifica intervalos de refeição entre 45 e 75 minutos.
           </p>
        </div>

        <div className="max-w-xl mx-auto">
          <FileUploader onFileSelected={handleFileSelected} isProcessing={isProcessing} />
          {error && (
            <div className="mt-4 p-4 bg-red-900/20 border border-red-500/30 rounded-lg flex items-center gap-3 text-red-400">
              <AlertTriangle className="w-5 h-5" />
              <span>{error}</span>
            </div>
          )}
        </div>
      </div>

      {data.length > 0 && (
        <div className="space-y-8 pb-12">
           {/* Main Download Button */}
           <div className="flex justify-center">
                <button
                onClick={handleDownloadAll}
                className="w-full md:w-auto flex items-center justify-center gap-3 bg-green-600 hover:bg-green-700 text-white px-8 py-4 rounded-xl font-bold shadow-lg hover:shadow-xl transition-all transform hover:-translate-y-0.5 text-lg"
                >
                <Download className="w-6 h-6" />
                <span>Baixar Planilha Completa (3 Abas)</span>
                </button>
           </div>
           
           <div className="border-t border-slate-700 pt-8">
                <h3 className="text-lg font-semibold text-slate-300 mb-6 flex items-center gap-2">
                    <Layers className="w-5 h-5" />
                    Visualização por Turno
                </h3>
                
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                        <ShiftCard 
                            title="Manhã" 
                            range="05:00 - 12:59"
                            icon={Sun} 
                            colorClass="orange" 
                            data={categorized.morning} 
                            onDownload={() => handleSingleDownload(categorized.morning, 'Manhã')}
                        />
                        <ShiftCard 
                            title="Tarde" 
                            range="13:00 - 17:59"
                            icon={Sunset} 
                            colorClass="blue" 
                            data={categorized.afternoon} 
                            onDownload={() => handleSingleDownload(categorized.afternoon, 'Tarde')}
                        />
                        <ShiftCard 
                            title="Noite" 
                            range="18:00 - 04:59"
                            icon={Moon} 
                            colorClass="indigo" 
                            data={categorized.night} 
                            onDownload={() => handleSingleDownload(categorized.night, 'Noite')}
                        />
                </div>
           </div>
        </div>
      )}
    </div>
  );
};

export default ShiftIdentifier;