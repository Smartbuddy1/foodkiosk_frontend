import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Camera, ExternalLink, FolderOpen, ImageOff, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import type { CategoryDto, MenuItemDto } from "@food/shared";
import { api, request, photoUrl } from "../lib/api";
import { appPath } from "../lib/appPath";
import { formatRupees } from "../lib/format";

type Option = { label: string; price: string; isDefault?: boolean };
type Catalog = { categories: CategoryDto[]; items: MenuItemDto[]; restaurantId: string };
type Mutation = (path: string, method: string, data: object | undefined, message: string) => Promise<boolean>;

function message(err: unknown) {
  return err instanceof Error ? err.message : "Could not update the menu.";
}

function Modal({title, children, close}: {title: string; children: ReactNode; close: () => void}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = ref.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return <dialog className="product-dialog" ref={ref} aria-label={title}
    onCancel={e => { e.preventDefault(); close(); }}>
    <header><h2>{title}</h2><button className="icon-btn" aria-label="Close" onClick={close}><X/></button></header>
    {children}
  </dialog>;
}

function Photo({src}: {src:string}) {
  const [failed, setFailed] = useState("");
  return src && src !== failed ? <img src={photoUrl(src)} alt="" loading="lazy" onError={() => setFailed(src)} />
    : <span className="missing-photo" title="No preview"><ImageOff size={21}/></span>;
}

// Normalise the camera image before upload and keep the JSON below the API body limit.
async function resizePhoto(file: File) {
  if (!["image/jpeg","image/png","image/webp"].includes(file.type) || file.size > 10 * 1024 * 1024)
    throw new Error("Choose a JPEG, PNG or WebP file up to 10 MB.");
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 960 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    for (const quality of [0.85,0.72,0.55]) {
      const encoded = canvas.toDataURL("image/jpeg",quality);
      if (encoded.startsWith("data:image/jpeg;") && encoded.length <= 700000) return encoded;
    }
    throw new Error("Try a smaller photo.");
  } finally { bitmap.close(); }
}

function Options({title, rows, change}: {title: "Variant" | "Add-on"; rows: Option[]; change:(rows: Option[])=>void}) {
  const update = (i: number, values: Partial<Option>) => change(rows.map((row,j)=>i===j ? {...row,...values} : row));
  return <div className="option-set">
    <div className="row-head"><h3>{title}s</h3>
      <button className="muted-btn" type="button" onClick={()=>change([...rows,{label:"",price:"0"}])}><Plus size={15}/> Add {title.toLowerCase()}</button>
    </div>
    {title==="Variant" && !!rows.length && <small>If every size costs extra, Standard will be added at the base price.</small>}
    {rows.map((row,i)=><div key={i} className="option-line">
      <label>{title} name<input required maxLength={60} value={row.label} onChange={e=>update(i,{label:e.target.value})}/></label>
      <label>Extra ₹<input type="number" min="0" max="9999999.99" step="0.01" required value={row.price} onChange={e=>update(i,{price:e.target.value})}/></label>
      <button type="button" className="icon-btn danger" aria-label={"Remove "+title+" "+(i+1)} onClick={()=>change(rows.filter((_,j)=>i!==j))}><X size={18}/></button>
    </div>)}
  </div>;
}

function ProductEditor({item, categories, save, close, busy, error}: {
  item?:MenuItemDto; categories:CategoryDto[]; save:Mutation; close:()=>void; busy:boolean; error:string;
}) {
  const [photo,setPhoto]=useState(item?.imageUrl || "");
  const [processing,setProcessing]=useState(false);
  const [issue,setIssue]=useState("");
  const [variants,setVariants]=useState<Option[]>(()=>item?.variants.map(v=>({label:v.label,price:String(v.priceDelta)})) || []);
  const [addons,setAddons]=useState<Option[]>(()=>item?.addons.map(a=>({label:a.label,price:String(a.price),isDefault:a.isDefault})) || []);
  const [optionsChanged,setOptionsChanged]=useState({variants:false,addons:false});
  const uploaded=photo.startsWith("data:image/jpeg;base64,") || photo.startsWith("/menu/photos/");
  async function upload(file:File) {
    setProcessing(true); setIssue("");
    try { setPhoto(await resizePhoto(file)); }
    catch (err) { setIssue(message(err)); }
    finally { setProcessing(false); }
  }
  async function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || processing) return;
    const form=new FormData(e.currentTarget);
    const field=(k:string)=>String(form.get(k) || "").trim();
    if (!photo) return setIssue("Upload a product photo or enter a secure image URL.");
    if (field("name").length<2) return setIssue("Enter at least two characters for the product name.");
    if ([...variants,...addons].some(o=>!o.label.trim())) return setIssue("Enter a name for each variant and add-on.");
    setIssue("");
    const sizes = variants.map(v=>({label:v.label,priceDelta:Number(v.price)}));
    if (sizes.length && sizes.every(v=>v.priceDelta>0)) sizes.unshift({label:"Standard",priceDelta:0});
    const dto = {
      name:field("name"), description:field("description"), categoryId:Number(field("categoryId")),
      price:Number(field("price")), imageUrl:photo===item?.imageUrl ? undefined : photo,
      isVeg:field("type")!=="nonveg", isVegan:field("type")==="vegan", isAvailable:form.has("available"),
      allergens:field("allergens").split(",").map(x=>x.trim()).filter(Boolean),
      variants: optionsChanged.variants ? sizes : undefined,
      addons: optionsChanged.addons ? addons.map(a=>({label:a.label, price:Number(a.price),isDefault:a.isDefault || false})) : undefined
    };
    if (await save(item ? "/items/"+item.id : "/items", item?"PUT":"POST", dto, item?"Product updated":"Product added")) close();
  }
  return <Modal title={item?"Edit product":"Add product"} close={close}>
    <form onSubmit={submit}>
      <div className="editor-fields">
        <div className="photo-input">
          <Photo src={photo}/>
          <div>
            <label className="secondary-button"><Camera size={17}/>{processing?"Preparing…":"Upload photo"}
              <input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp" disabled={processing || busy}
                onChange={e=>{const f=e.target.files?.[0]; if(f) void upload(f); e.target.value="";}}/>
            </label>
            <small>JPG, PNG or WebP · up to 10 MB</small>
            <label>Or use an image URL<input type="url" placeholder="https://…" pattern="https://.+" disabled={processing}
              value={uploaded ? "" : photo}
              onChange={e=>{setPhoto(e.target.value.trim());setIssue("");}}/></label>
          </div>
        </div>
        <label>Product name<input name="name" required minLength={2} maxLength={120} defaultValue={item?.name} placeholder="e.g. Paneer tikka roll"/></label>
        <label>Category<select required name="categoryId" defaultValue={item?.categoryId || categories.find(c=>c.isActive)?.id}>
          {categories.map(c=><option key={c.id} value={c.id}>{c.name}{c.isActive?"":" (hidden)"}</option>)}</select></label>
        <label>Price (₹)<input type="number" name="price" min="0.01" max="9999999.99" step="0.01" required placeholder="0.00" defaultValue={item?.price}/></label>
        <label>Food type<select name="type" defaultValue={item?.isVegan?"vegan":item?.isVeg===false?"nonveg":"veg"}>
          <option value="veg">Vegetarian</option><option value="nonveg">Non-vegetarian</option><option value="vegan">Vegan</option>
        </select></label>
        <label className="wide">Description<textarea name="description" rows={2} maxLength={600} defaultValue={item?.description}/></label>
        <label className="wide">Allergens<input name="allergens" placeholder="e.g. Milk, nuts" defaultValue={item?.allergens?.join(", ")}/></label>
        <label className="check-field wide"><input type="checkbox" name="available" defaultChecked={item?.isAvailable ?? true}/> Available to order</label>
        <Options title="Variant" rows={variants} change={rows=>{setVariants(rows);setOptionsChanged({...optionsChanged,variants:true});}}/>
        <Options title="Add-on" rows={addons} change={rows=>{setAddons(rows);setOptionsChanged({...optionsChanged,addons:true});}}/>
      </div>
      <footer>{(issue||error) && <p role="alert">{issue||error}</p>}
        <button className="secondary-button" type="button" onClick={close}>Cancel</button>
        <button className="primary-button" disabled={busy||processing}>{busy?"Saving…":"Save product"}</button>
      </footer>
    </form>
  </Modal>;
}

function CategoryEditor({categories,close,save,busy,error}:{
  categories:CategoryDto[];close:()=>void;save:Mutation;busy:boolean;error:string;
}) {
  const [editing,setEditing]=useState<CategoryDto>();
  const [notice,setNotice]=useState("");
  async function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form=e.currentTarget;
    const data=new FormData(form);
    setNotice("");
    if(await save(editing?"/categories/"+editing.id:"/categories",editing?"PUT":"POST",{
      name:data.get("name"),displayOrder:Number(data.get("order")),isActive:data.has("active")
    },"Category saved")) {
      setEditing(undefined); form.reset();setNotice("Category saved");
    }
  }
  return <Modal title="Manage categories" close={close}>
    <form key={editing?.id || "new"} onSubmit={submit}>
      <div className="editor-fields">
        <label>Category name<input name="name" placeholder="e.g. Snacks" required minLength={2} maxLength={80} defaultValue={editing?.name}/></label>
        <label>Display order<input type="number" required name="order" min="0" max="99999" defaultValue={editing?.displayOrder ?? categories.length}/></label>
        <label className="check-field wide"><input type="checkbox" name="active" defaultChecked={editing?.isActive ?? true}/> Show category and products on kiosk</label>
      </div>
      <div className="flow-actions">
        {editing && <button type="button" className="ghost-button" onClick={()=>setEditing(undefined)}>Cancel edit</button>}
        <button disabled={busy} className="primary-button">{editing?"Save category":"Add category"}</button>
      </div>
    </form>
    {error ? <p role="alert">{error}</p> : notice && <p role="status">{notice}</p>}
    <div className="cat-list">
      {categories.map(c=><div className="row-head" key={c.id}><span>{c.name} {!c.isActive && <small>Hidden</small>}</span>
        <button className="icon-btn" aria-label={"Edit "+c.name} onClick={()=>{setEditing(c);setNotice("");}}><Pencil size={16}/></button>
        <button className="icon-btn danger" disabled={busy} aria-label={"Delete "+c.name} onClick={async()=>{
          if (confirm("Delete "+c.name+"? Only empty categories can be deleted.") &&
            await save("/categories/"+c.id,"DELETE",undefined,"Category deleted")) {
              setEditing(undefined); setNotice("Category deleted");
            }
        }}><Trash2 size={16}/></button></div>)}
    </div>
    <footer><button className="secondary-button" onClick={close}>Done</button></footer>
  </Modal>;
}

export default function Products({token, startAdding = false}:{token:string; startAdding?:boolean}) {
  const [catalog,setCatalog]=useState<Catalog>();
  const [panel,setPanel]=useState<"categories"|"product"|null>(startAdding ? "product" : null);
  const [editing,setEditing]=useState<MenuItemDto>();
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  const [query,setQuery]=useState("");
  const [category,setCategory]=useState("");
  const [status,setStatus]=useState("");
  async function load(){
    const [products, groups]=await Promise.all([api.adminMenuItems(token),api.adminCategories(token)]);
    setCatalog({...groups,items:products.items});
  }
  useEffect(()=>{void load().catch(e=>setError(message(e)));},[token]);
  function open(next:typeof panel,item?:MenuItemDto){
    if(busy)return;
    setEditing(item);setPanel(next);setError("");setNotice("");
  }
  function close(){setPanel(null);setError("");}
  const save: Mutation = async (path,method,data,success) => {
    if(busy)return false;
    setBusy(true); setError(""); setNotice("");
    try {
      await request("/admin/menu"+path,{token,method,body:JSON.stringify(data)});
      setNotice(success);
      if(method==="POST" || path.startsWith("/categories")){
        setQuery("");setCategory("");setStatus("");
      }
      try { await load(); }
      catch { setCatalog(undefined); setPanel(null); setNotice(success+". Reload the catalog to see changes."); }
      return true;
    } catch(err) {setError(message(err)); return false;}
    finally {setBusy(false);}
  };
  if(!catalog)return <div className="module-card">{error || notice || "Loading menu…"}
    {(error||notice)&&<button className="secondary-button" onClick={()=>load().catch(e=>setError(message(e)))}>Reload</button>}</div>;
  const {items,categories,restaurantId}=catalog;
  const visible=items.filter(i=>
    (!category || String(i.categoryId)===category) &&
    (!status || (status==="available" ? i.isAvailable : !i.isAvailable)) &&
    [i.name,i.category?.name,i.description].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  const props={categories,busy,error,save,close};
  return <section className="catalog">
    <div className="row-head">
      <div><h2>Product catalog</h2><p>{items.length} {items.length===1?"product":"products"} · {categories.length} {categories.length===1?"category":"categories"} · {items.filter(i=>!i.isAvailable).length} sold out</p></div>
      {restaurantId && <a className="ghost-button" target="_blank" rel="noopener" href={appPath("preview?previewMenu="+encodeURIComponent(restaurantId))}><ExternalLink size={16}/>Preview kiosk</a>}
      <button className="secondary-button" onClick={()=>open("categories")}><FolderOpen size={16}/>Categories</button>
      <button className="primary-button" onClick={()=>open(categories.length?"product":"categories")}><Plus size={18}/>Add product</button>
    </div>
    {!panel && error && <p role="alert">{error}</p>}
    {!panel && notice && <p role="status">{notice}</p>}
    <div className="catalog-panel">
      <div className="product-tools">
        <label><Search size={17}/><input type="search" aria-label="Search products" value={query} placeholder="Search products" onChange={e=>setQuery(e.target.value)}/></label>
        <select aria-label="Filter category" value={category} onChange={e=>setCategory(e.target.value)}>
          <option value="">All categories</option>
          {categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select aria-label="Filter availability" value={status} onChange={e=>setStatus(e.target.value)}>
          <option value="">All availability</option><option value="available">Available</option><option value="sold">Sold out</option>
        </select>
      </div>
      <div className="product-row product-heading"><span>Product</span><span>Category</span><span>Price</span><span>Availability</span><span>Actions</span></div>
      {visible.map(item=><article key={item.id} className="product-row">
        <div className="product-name"><Photo src={item.imageUrl}/><div><strong>{item.name}</strong>
          <small>{item.isVegan?"Vegan":item.isVeg?"Veg":"Non-veg"}{item.variants.length?" · "+item.variants.length+(item.variants.length===1?" variant":" variants"):""}{item.addons.length?" · "+item.addons.length+" add-ons":""}</small>
        </div></div>
        <span>{item.category?.name}{item.category?.isActive===false && <small>Hidden</small>}</span>
        <strong>{formatRupees(item.price)}</strong>
        <button role="switch" aria-checked={item.isAvailable} aria-label={"Availability of "+item.name} className="stock" disabled={busy}
          onClick={()=>save("/items/"+item.id,"PUT",{isAvailable:!item.isAvailable},item.name+(item.isAvailable?" marked sold out":" available"))}>
          <i/>{item.isAvailable?"Available":"Sold out"}</button>
        <div className="product-actions">
          <button className="secondary-button" onClick={()=>open("product",item)}><Pencil size={15}/>Edit</button>
          <button className="icon-btn danger" aria-label={"Delete "+item.name} disabled={busy} onClick={()=>{
            if (confirm("Delete "+item.name+" permanently? To keep it on the menu, use Sold out instead.")) void save("/items/"+item.id,"DELETE",undefined,"Product deleted");
          }}><Trash2 size={17}/></button>
        </div>
      </article>)}
      {!visible.length && <div className="catalog-empty"><FolderOpen size={34}/>
        <h3>{items.length?"No matching products":"Your menu is empty"}</h3>
        <p>{items.length?"Try another name or filter.":categories.length?"Add your first product with its price and photo.":"Create a category to start adding products."}</p>
        {items.length ? <button className="secondary-button" onClick={()=>{setQuery("");setCategory("");setStatus("");}}>Clear filters</button>
         : !categories.length && <button className="secondary-button" onClick={()=>open("categories")}>Create category</button>}
      </div>}
    </div>
    {panel==="product" && categories.length > 0 && <ProductEditor {...props} item={editing}/>}
    {(panel==="categories" || (panel==="product" && !categories.length)) && <CategoryEditor {...props}/>}
  </section>;
}
