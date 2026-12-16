import {ResponsiveContainer,LineChart,Line,XAxis,YAxis,CartesianGrid,PieChart,Pie,Cell,Tooltip} from "recharts";
export function FleetCharts({trend,statuses}:{trend:{date:string;revenue:number}[];statuses:string[]}){
  const days=Array.from({length:7},(_,i)=>{const date=new Date(Date.now()+19800000);date.setUTCDate(date.getUTCDate()-6+i);return {day:date.toLocaleDateString(undefined,{weekday:"short",timeZone:"UTC"}),revenue:trend.find(d=>d.date===date.toISOString().slice(0,10))?.revenue||0}});
  const distribution=["Online","Offline","Disabled"].map(name=>({name,value:statuses.filter(s=>s===name).length}));
  return <div className="dashboard-two-col">
    <section className="module-card"><div className="dashboard-card-header"><div><h2>7-Day Daily Revenue</h2><p>Daily collections over the last seven days</p></div></div>
      <div className="h-64"><ResponsiveContainer width="100%" height="100%"><LineChart data={days}><CartesianGrid strokeDasharray="3 3"/><XAxis dataKey="day"/><YAxis/><Tooltip/><Line type="monotone" dataKey="revenue" stroke="#2563eb" strokeWidth={3}/></LineChart></ResponsiveContainer></div></section>
    <section className="module-card"><div className="dashboard-card-header"><div><h2>Kiosk Status Distribution</h2><p>Connectivity across your kiosks</p></div></div>
      <div className="h-52"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={distribution} dataKey="value" innerRadius="60%" outerRadius="85%">{["#10b981","#f59e0b","#94a3b8"].map(c=><Cell key={c} fill={c}/>)}</Pie><Tooltip/></PieChart></ResponsiveContainer></div>
      <div className="flex flex-wrap gap-4">{distribution.map(d=><span key={d.name}>{d.value} {d.name.toLowerCase()}</span>)}</div>
    </section>
  </div>
}
