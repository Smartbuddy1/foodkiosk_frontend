import { type LucideIcon } from "lucide-react";
export function PortalMetric({label,value,detail,icon:Icon,color}:{label:string;value:string|number;detail:string;icon:LucideIcon;color:string}){
  return <div className="metric-card"><span className="metric-title">{label}</span><strong className="metric-value">{value}</strong><span className="trend-pill">{detail}</span><div className="metric-icon-box" style={{background:color}}><Icon size={22}/></div></div>
}
