//! Puente JNI con el motor del bloqueador de Brave para Naviris Android.
//! Lo llama `com.estudiodeiris.naviris.MotorBrave` (ver Adblock.kt).
//! Un motor vive detrás de un puntero (`jlong`): se crea con `montar` o `cargar`
//! y se libera con `liberar`. Las consultas solo leen, desde cualquier hilo.

use adblock::lists::{FilterSet, ParseOptions};
use adblock::resources::PermissionMask;
use adblock::request::Request;
use adblock::resources::Resource;
use adblock::Engine;
use jni::objects::{JByteArray, JClass, JIntArray, JObjectArray, JString};
use jni::sys::{jbyteArray, jlong, jstring};
use jni::JNIEnv;

fn motor<'a>(h: jlong) -> Option<&'a Engine> {
    if h == 0 { None } else { Some(unsafe { &*(h as *const Engine) }) }
}

fn texto(env: &mut JNIEnv, s: &JString) -> String {
    if s.is_null() { return String::new(); }
    env.get_string(s).map(|v| v.into()).unwrap_or_default()
}

fn devolver(env: &mut JNIEnv, s: &str) -> jstring {
    env.new_string(s).map(|v| v.into_raw()).unwrap_or(std::ptr::null_mut())
}

/// Monta el motor con las listas guardadas en `rutas` (archivos de texto); `mascaras[i]` son los permisos de `rutas[i]`
/// (los scriptlets `trusted-*` solo valen en listas con permiso, como en Brave).
#[no_mangle]
pub extern "system" fn Java_com_estudiodeiris_naviris_MotorBrave_montar(
    mut env: JNIEnv, _c: JClass, rutas: JObjectArray, mascaras: JIntArray,
) -> jlong {
    let n = env.get_array_length(&rutas).unwrap_or(0);
    let mut ms = vec![0i32; n as usize];
    let _ = env.get_int_array_region(&mascaras, 0, &mut ms);
    let mut set = FilterSet::new(false);
    for i in 0..n {
        let o = match env.get_object_array_element(&rutas, i) { Ok(o) => o, Err(_) => continue };
        let ruta = texto(&mut env, &JString::from(o));
        let Ok(t) = std::fs::read_to_string(&ruta) else { continue };
        let opciones = ParseOptions { permissions: PermissionMask::from_bits(ms[i as usize] as u8), ..ParseOptions::default() };
        set.add_filter_list(t, opciones);
    }
    Box::into_raw(Box::new(Engine::new_with_filter_set(set))) as jlong
}

/// Carga un motor guardado con `serializar` (mucho más rápido que montarlo).
#[no_mangle]
pub extern "system" fn Java_com_estudiodeiris_naviris_MotorBrave_cargar(env: JNIEnv, _c: JClass, bin: JByteArray) -> jlong {
    let datos = match env.convert_byte_array(&bin) { Ok(d) => d, Err(_) => return 0 };
    let mut e = Engine::default();
    if e.deserialize(&datos).is_err() { return 0; }
    Box::into_raw(Box::new(e)) as jlong
}

#[no_mangle]
pub extern "system" fn Java_com_estudiodeiris_naviris_MotorBrave_serializar(env: JNIEnv, _c: JClass, h: jlong) -> jbyteArray {
    let Some(e) = motor(h) else { return std::ptr::null_mut() };
    env.byte_array_from_slice(&e.serialize()).map(|a| a.into_raw()).unwrap_or(std::ptr::null_mut())
}

/// Scriptlets y sustitutos de `$redirect=` (el resources.json del escritorio).
/// Se llama antes de empezar a consultar el motor.
#[no_mangle]
pub extern "system" fn Java_com_estudiodeiris_naviris_MotorBrave_recursos(mut env: JNIEnv, _c: JClass, h: jlong, json: JString) -> jni::sys::jboolean {
    if h == 0 { return 0; }
    let t = texto(&mut env, &json);
    let lista: Vec<Resource> = match serde_json::from_str(&t) { Ok(l) => l, Err(_) => return 0 };
    let e = unsafe { &mut *(h as *mut Engine) };
    e.use_resources(lista);
    1
}

#[no_mangle]
pub extern "system" fn Java_com_estudiodeiris_naviris_MotorBrave_liberar(_env: JNIEnv, _c: JClass, h: jlong) {
    if h != 0 { unsafe { drop(Box::from_raw(h as *mut Engine)); } }
}

/// null = dejar pasar; "" = bloquear; "data:…" = sustituir por ese recurso ($redirect).
#[no_mangle]
pub extern "system" fn Java_com_estudiodeiris_naviris_MotorBrave_comprobar(
    mut env: JNIEnv, _c: JClass, h: jlong, url: JString, origen: JString, tipo: JString,
) -> jstring {
    let Some(e) = motor(h) else { return std::ptr::null_mut() };
    let (u, o, t) = (texto(&mut env, &url), texto(&mut env, &origen), texto(&mut env, &tipo));
    let req = match Request::new(&u, &o, &t, "GET") { Ok(r) => r, Err(_) => return std::ptr::null_mut() };
    let r = e.check_network_request(&req);
    if r.should_block() { if let Some(red) = &r.redirect { return devolver(&mut env, red); } }
    if r.should_block() { return devolver(&mut env, ""); }
    std::ptr::null_mut()
}

/// Lo cosmético de una página: {"css":[…],"script":"…","generichide":bool,"excepciones":[…]}.
#[no_mangle]
pub extern "system" fn Java_com_estudiodeiris_naviris_MotorBrave_cosmetico(mut env: JNIEnv, _c: JClass, h: jlong, url: JString) -> jstring {
    let Some(e) = motor(h) else { return std::ptr::null_mut() };
    let u = texto(&mut env, &url);
    let r = e.url_cosmetic_resources(&u);
    let v = serde_json::json!({
        "css": r.hide_selectors.iter().collect::<Vec<_>>(),
        "script": r.injected_script,
        "generichide": r.generichide,
        "excepciones": r.exceptions.iter().collect::<Vec<_>>(),
    });
    devolver(&mut env, &v.to_string())
}

/// Selectores genéricos de clase e id que tocan a lo que hay en la página.
#[no_mangle]
pub extern "system" fn Java_com_estudiodeiris_naviris_MotorBrave_claseId(
    mut env: JNIEnv, _c: JClass, h: jlong, clases: JString, ids: JString, excepciones: JString,
) -> jstring {
    let Some(e) = motor(h) else { return std::ptr::null_mut() };
    let lee = |env: &mut JNIEnv, s: &JString| -> Vec<String> { serde_json::from_str(&texto(env, s)).unwrap_or_default() };
    let (c, i, x) = (lee(&mut env, &clases), lee(&mut env, &ids), lee(&mut env, &excepciones));
    let exc: std::collections::HashSet<String> = x.into_iter().collect();
    let sel = e.hidden_class_id_selectors(c.iter().map(|s| s.as_str()), i.iter().map(|s| s.as_str()), &exc);
    devolver(&mut env, &sel.join(","))
}
