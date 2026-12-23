// Consistent desktop tabs / mobile section chooser; mounting only the selected section
// keeps public directory requests bounded and prevents clutter.
export default function ProfileTabs({sections,value,onChange}){
 return <div className="profile-section-nav"><div className="profile-tab-buttons" role="group" aria-label="Profile sections">{Object.entries(sections).map(([k,label])=><button key={k} aria-pressed={value===k} onClick={()=>onChange(k)}>{label}</button>)}</div><label className="profile-section-select"><span>Profile section</span><select aria-label="Profile section" value={value} onChange={e=>onChange(e.target.value)}>{Object.entries(sections).map(([k,label])=><option key={k} value={k}>{label}</option>)}</select></label></div>
}
