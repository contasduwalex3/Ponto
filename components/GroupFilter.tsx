import React, { useState } from 'react';
import { Upload, Filter, ArrowRight, CheckCircle2, AlertTriangle, Download, X, Eye, Calculator, UserSquare2, Merge, Layers, FileSpreadsheet } from 'lucide-react';
import { extractGroupsFromFile, filterRecordsByGroup, downloadFile } from '../services/timesheetService';
import { ViewType } from '../App';
import FileUploader from './FileUploader';

interface GroupFilterProps {
    onTransfer: (file: File, target: ViewType) => void;
}

const GroupFilter: React.FC<GroupFilterProps> = ({ onTransfer }) => {
    const [file, setFile] = useState<File | null>(null);
    const [isProcessing, setIsProcessing] = useState(false);
    const [groups, setGroups] = useState<string[]>([]);
    const [selectedGroup, setSelectedGroup] = useState<string>('');
    const [error, setError] = useState<string | null>(null);
    
    // Result
    const [resultFile, setResultFile] = useState<File | null>(null);
    const [resultCount, setResultCount] = useState<number>(0);
    const [previewData, setPreviewData] = useState<any[]>([]);

    const handleFileSelected = async (uploadedFile: File) => {
        setIsProcessing(true);
        setError(null);
        setFile(uploadedFile);
        setGroups([]);
        setSelectedGroup('');
        setResultFile(null);

        try {
            // Delay for UI
            setTimeout(async () => {
                try {
                    const { groups } = await extractGroupsFromFile(uploadedFile);
                    setGroups(groups);
                    if (groups.length === 0) {
                        setError("Nenhum grupo encontrado na coluna identificada.");
                    } else {
                        setSelectedGroup(groups[0]);
                    }
                } catch (err: any) {
                    console.error(err);
                    setError(err.message || "Erro ao ler grupos.");
                } finally {
                    setIsProcessing(false);
                }
            }, 300);
        } catch (e) {
            setIsProcessing(false);
            setError("Erro inesperado.");
        }
    };

    const handleApplyFilter = async () => {
        if (!file || !selectedGroup) return;

        setIsProcessing(true);
        setError(null);

        try {
            const { file: newFile, count, filteredData } = await filterRecordsByGroup(file, selectedGroup);
            setResultFile(newFile);
            setResultCount(count);
            setPreviewData(filteredData);
            setIsProcessing(false);
        } catch (err: any) {
            console.error(err);
            setError(err.message || "Erro ao filtrar.");
            setIsProcessing(false);
        }
    };

    const handleDownload = () => {
        if (resultFile) downloadFile(resultFile);
    };

    const handleTransfer = (target: ViewType) => {
        if (resultFile) {
            onTransfer(resultFile, target);
        }
    };

    const reset = () => {
        setFile(null);
        setGroups([]);
        setResultFile(null);
    };

    return (
        <div className="animate-fade-in space-y-8">
            <div className="bg-slate-800 rounded-xl shadow-lg p-6 md:p-8 border border-slate-700">
                <div className="text-center mb-8">
                    <h2 className="text-2xl font-bold text-slate-100 flex items-center justify-center gap-2">
                        <Filter className="w-8 h-8 text-pink-500" />
                        Filtro de Grupo
                    </h2>
                    <p className="text-slate-400 mt-2 max-w-2xl mx-auto">
                        Separe sua planilha por Departamento, Setor ou Grupo. O sistema identifica a coluna automaticamente.
                    </p>
                </div>

                {!file && (
                    <div className="max-w-xl mx-auto">
                        <FileUploader onFileSelected={handleFileSelected} isProcessing={isProcessing} />
                        {error && (
                            <div className="mt-4 p-4 bg-red-900/20 border border-red-500/30 rounded-lg flex items-center gap-3 text-red-400">
                                <AlertTriangle className="w-5 h-5" />
                                <span>{error}</span>
                            </div>
                        )}
                    </div>
                )}

                {file && !resultFile && (
                    <div className="max-w-xl mx-auto space-y-6 animate-fade-in">
                         <div className="flex items-center justify-between p-4 bg-slate-700/50 rounded-lg border border-slate-600">
                             <div className="flex items-center gap-3">
                                 <FileSpreadsheet className="w-6 h-6 text-pink-400" />
                                 <span className="font-medium text-slate-200">{file.name}</span>
                             </div>
                             <button onClick={reset} className="text-sm text-slate-400 hover:text-white hover:underline">
                                 Trocar arquivo
                             </button>
                         </div>

                         {groups.length > 0 && (
                             <div className="space-y-4">
                                 <div>
                                     <label className="block text-sm font-bold text-slate-400 uppercase mb-2">Selecione o Grupo/Setor</label>
                                     <select 
                                        value={selectedGroup} 
                                        onChange={(e) => setSelectedGroup(e.target.value)}
                                        className="w-full bg-slate-900 border border-slate-600 rounded-lg px-4 py-3 text-white focus:border-pink-500 outline-none"
                                     >
                                         {groups.map(g => <option key={g} value={g}>{g}</option>)}
                                     </select>
                                 </div>
                                 
                                 <button
                                    onClick={handleApplyFilter}
                                    disabled={isProcessing}
                                    className="w-full bg-pink-600 hover:bg-pink-700 text-white font-bold py-3 rounded-lg shadow-lg flex items-center justify-center gap-2 transition-all"
                                 >
                                     {isProcessing ? (
                                         <span>Processando...</span>
                                     ) : (
                                         <>
                                            <Filter className="w-5 h-5" />
                                            Filtrar Registros
                                         </>
                                     )}
                                 </button>
                             </div>
                         )}

                         {error && (
                            <div className="p-4 bg-red-900/20 border border-red-500/30 rounded-lg flex items-center gap-3 text-red-400">
                                <AlertTriangle className="w-5 h-5" />
                                <span>{error}</span>
                            </div>
                        )}
                    </div>
                )}
            </div>

            {resultFile && (
                <div className="bg-pink-900/10 border border-pink-500/20 rounded-xl p-6 shadow-sm animate-fade-in">
                    <div className="text-center mb-6">
                        <div className="inline-flex p-3 rounded-full bg-pink-900/30 text-pink-400 mb-3 border border-pink-500/30">
                            <CheckCircle2 className="w-6 h-6" />
                        </div>
                        <h3 className="text-xl font-bold text-pink-400 mb-1">Filtro Aplicado!</h3>
                        <p className="text-pink-200/80">
                            Grupo: <strong className="text-white">{selectedGroup}</strong> • <strong className="text-white">{resultCount}</strong> registros encontrados.
                        </p>
                    </div>

                    {/* PREVIEW TABLE */}
                    {previewData.length > 0 && (
                        <div className="mb-6 bg-slate-800 rounded-lg border border-slate-700 overflow-hidden shadow-sm">
                            <div className="bg-pink-900/30 px-4 py-2 flex items-center gap-2 text-pink-300 font-semibold text-sm border-b border-pink-500/20">
                                <Eye className="w-4 h-4" /> Pré-visualização (5 primeiros)
                            </div>
                            <div className="overflow-x-auto">
                                <table className="w-full text-xs text-left">
                                    <thead className="bg-slate-900/50 text-slate-400 font-medium border-b border-slate-700">
                                        <tr>
                                            {Object.keys(previewData[0]).slice(0, 5).map(key => (
                                                <th key={key} className="px-4 py-2 whitespace-nowrap">{key}</th>
                                            ))}
                                            {Object.keys(previewData[0]).length > 5 && <th className="px-4 py-2">...</th>}
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-700">
                                        {previewData.slice(0, 5).map((row, idx) => (
                                            <tr key={idx} className="hover:bg-slate-700/50">
                                                {Object.values(row).slice(0, 5).map((val: any, vIdx) => (
                                                    <td key={vIdx} className="px-4 py-2 whitespace-nowrap text-slate-300">
                                                        {val instanceof Date ? val.toLocaleDateString() : String(val)}
                                                    </td>
                                                ))}
                                                {Object.keys(row).length > 5 && <td className="px-4 py-2 text-slate-600">...</td>}
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    {/* ACTIONS */}
                    <div className="space-y-4">
                        <button
                            onClick={handleDownload}
                            className="w-full flex items-center justify-center gap-2 bg-slate-800 border-2 border-pink-600 text-pink-500 hover:bg-pink-600 hover:text-white px-6 py-3 rounded-lg font-bold transition-all"
                        >
                            <Download className="w-5 h-5" />
                            Baixar Planilha Filtrada
                        </button>

                        <div className="relative flex py-2 items-center">
                            <div className="flex-grow border-t border-slate-700"></div>
                            <span className="flex-shrink-0 mx-4 text-slate-500 text-xs uppercase font-bold">Enviar para outro módulo</span>
                            <div className="flex-grow border-t border-slate-700"></div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                            <button
                                onClick={() => handleTransfer('PROCESSOR')}
                                className="flex flex-col items-center justify-center gap-2 bg-blue-700 hover:bg-blue-600 text-white px-3 py-3 rounded-lg font-medium shadow-sm transition-colors text-xs md:text-sm text-center"
                            >
                                <Calculator className="w-5 h-5 mb-1" />
                                <span>Tratamento de Ponto</span>
                            </button>
                            <button
                                onClick={() => handleTransfer('MERGER')}
                                className="flex flex-col items-center justify-center gap-2 bg-purple-700 hover:bg-purple-600 text-white px-3 py-3 rounded-lg font-medium shadow-sm transition-colors text-xs md:text-sm text-center"
                            >
                                <Merge className="w-5 h-5 mb-1" />
                                <span>Unificar Planilhas</span>
                            </button>
                            <button
                                onClick={() => handleTransfer('DAILY')}
                                className="flex flex-col items-center justify-center gap-2 bg-orange-700 hover:bg-orange-600 text-white px-3 py-3 rounded-lg font-medium shadow-sm transition-colors text-xs md:text-sm text-center"
                            >
                                <UserSquare2 className="w-5 h-5 mb-1" />
                                <span>Análise de Diaristas</span>
                            </button>
                        </div>
                        
                        <div className="pt-4 text-center">
                            <button onClick={reset} className="text-sm text-slate-500 hover:text-slate-300 underline">
                                Filtrar outro arquivo
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default GroupFilter;