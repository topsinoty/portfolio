use wit_parser::{Function, Handle, Interface, Resolve, Type, TypeDefKind, TypeId};

pub struct Compare<'a> {
    pub want: &'a Resolve,
    pub have: &'a Resolve,
}

fn unalias(resolve: &Resolve, ty: Type) -> Type {
    match ty {
        Type::Id(id) => match resolve.types.get(id).map(|def| &def.kind) {
            Some(TypeDefKind::Type(inner)) => unalias(resolve, *inner),
            _ => ty,
        },
        _ => ty,
    }
}

fn describe(resolve: &Resolve, ty: Type) -> String {
    match ty {
        Type::Id(id) => resolve.types.get(id).map_or_else(String::new, |def| {
            def.name.clone().unwrap_or_else(|| def.kind.as_str().into())
        }),
        _ => format!("{ty:?}").to_lowercase(),
    }
}

fn kind(resolve: &Resolve, id: TypeId) -> Option<&TypeDefKind> {
    resolve.types.get(id).map(|def| &def.kind)
}

fn resource(resolve: &Resolve, handle: &Handle) -> Option<String> {
    let (Handle::Own(id) | Handle::Borrow(id)) = handle;
    resolve.types.get(*id).and_then(|def| def.name.clone())
}

impl Compare<'_> {
    fn differ(&self, path: &str, want: Type, have: Type) -> String {
        format!(
            "{path} is {} in the interface, {} in the package",
            describe(self.want, want),
            describe(self.have, have)
        )
    }

    fn options(&self, path: &str, want: Option<Type>, have: Option<Type>) -> Result<(), String> {
        match (want, have) {
            (Some(want), Some(have)) => self.ty(path, want, have),
            (None, None) => Ok(()),
            _ => Err(format!("{path} differs in whether it carries a value")),
        }
    }

    fn names<'n>(
        path: &str,
        want: impl ExactSizeIterator<Item = &'n String>,
        have: impl ExactSizeIterator<Item = &'n String>,
    ) -> Result<(), String> {
        if want.len() != have.len() {
            return Err(format!(
                "{path} has {} cases in the interface, {} in the package",
                want.len(),
                have.len()
            ));
        }
        want.zip(have)
            .try_for_each(|(want, have)| match want == have {
                true => Ok(()),
                false => Err(format!("{path}.{want} is named {have} in the package")),
            })
    }

    pub fn ty(&self, path: &str, want: Type, have: Type) -> Result<(), String> {
        let (want, have) = (unalias(self.want, want), unalias(self.have, have));
        let (Type::Id(want_id), Type::Id(have_id)) = (want, have) else {
            return match want == have {
                true => Ok(()),
                false => Err(self.differ(path, want, have)),
            };
        };
        let differ = || self.differ(path, want, have);
        let (Some(want_kind), Some(have_kind)) =
            (kind(self.want, want_id), kind(self.have, have_id))
        else {
            return Err(differ());
        };
        match (want_kind, have_kind) {
            (TypeDefKind::Record(w), TypeDefKind::Record(h)) => {
                Self::names(
                    path,
                    w.fields.iter().map(|f| &f.name),
                    h.fields.iter().map(|f| &f.name),
                )?;
                w.fields
                    .iter()
                    .zip(&h.fields)
                    .try_for_each(|(w, h)| self.ty(&format!("{path}.{}", w.name), w.ty, h.ty))
            }
            (TypeDefKind::Variant(w), TypeDefKind::Variant(h)) => {
                Self::names(
                    path,
                    w.cases.iter().map(|c| &c.name),
                    h.cases.iter().map(|c| &c.name),
                )?;
                w.cases
                    .iter()
                    .zip(&h.cases)
                    .try_for_each(|(w, h)| self.options(&format!("{path}.{}", w.name), w.ty, h.ty))
            }
            (TypeDefKind::Enum(w), TypeDefKind::Enum(h)) => Self::names(
                path,
                w.cases.iter().map(|c| &c.name),
                h.cases.iter().map(|c| &c.name),
            ),
            (TypeDefKind::Flags(w), TypeDefKind::Flags(h)) => Self::names(
                path,
                w.flags.iter().map(|f| &f.name),
                h.flags.iter().map(|f| &f.name),
            ),
            (TypeDefKind::Tuple(w), TypeDefKind::Tuple(h)) if w.types.len() == h.types.len() => w
                .types
                .iter()
                .zip(&h.types)
                .enumerate()
                .try_for_each(|(index, (w, h))| self.ty(&format!("{path}.{index}"), *w, *h)),
            (TypeDefKind::Option(w), TypeDefKind::Option(h))
            | (TypeDefKind::List(w), TypeDefKind::List(h)) => self.ty(path, *w, *h),
            (TypeDefKind::FixedLengthList(w, wn), TypeDefKind::FixedLengthList(h, hn))
                if wn == hn =>
            {
                self.ty(path, *w, *h)
            }
            (TypeDefKind::Map(wk, wv), TypeDefKind::Map(hk, hv)) => {
                self.ty(&format!("{path}.key"), *wk, *hk)?;
                self.ty(&format!("{path}.value"), *wv, *hv)
            }
            (TypeDefKind::Result(w), TypeDefKind::Result(h)) => {
                self.options(&format!("{path}.ok"), w.ok, h.ok)?;
                self.options(&format!("{path}.error"), w.err, h.err)
            }
            (TypeDefKind::Future(w), TypeDefKind::Future(h))
            | (TypeDefKind::Stream(w), TypeDefKind::Stream(h)) => self.options(path, *w, *h),
            (TypeDefKind::Handle(w), TypeDefKind::Handle(h))
                if std::mem::discriminant(w) == std::mem::discriminant(h)
                    && resource(self.want, w) == resource(self.have, h) =>
            {
                Ok(())
            }
            (TypeDefKind::Resource, TypeDefKind::Resource) => Ok(()),
            _ => Err(differ()),
        }
    }

    pub fn function(&self, path: &str, want: &Function, have: &Function) -> Result<(), String> {
        Self::names(
            path,
            want.params.iter().map(|p| &p.name),
            have.params.iter().map(|p| &p.name),
        )?;
        want.params
            .iter()
            .zip(&have.params)
            .try_for_each(|(w, h)| self.ty(&format!("{path}.{}", w.name), w.ty, h.ty))?;
        self.options(&format!("{path} result"), want.result, have.result)
    }

    pub fn interface(
        &self,
        label: &str,
        want: &Interface,
        have: &Interface,
        exact: bool,
    ) -> Result<(), String> {
        for (name, have_fn) in &have.functions {
            let want_fn = want
                .functions
                .get(name)
                .ok_or_else(|| format!("{label}: {name} is not in the interface"))?;
            self.function(&format!("{label}: {name}"), want_fn, have_fn)?;
        }
        if let Some(name) = want
            .functions
            .keys()
            .find(|name| exact && !have.functions.contains_key(*name))
        {
            return Err(format!("{label}: {name} is missing"));
        }
        for (name, have_ty) in &have.types {
            let want_ty = want
                .types
                .get(name)
                .ok_or_else(|| format!("{label}: {name} is not in the interface"))?;
            self.ty(
                &format!("{label}: {name}"),
                Type::Id(*want_ty),
                Type::Id(*have_ty),
            )?;
        }
        Ok(())
    }
}
